import type PubNubType from 'pubnub';
import type { ChatMessageData, ChatUser, ChatWidget, RegisterValues } from '../../components/index.js';
import { advanceStatus, connectWithRetry, mergeHistory, readJson, writeJson } from '../shared.js';
import { adminPushPayload, isAccessDenied, isConnected, isSubscriptionLost, readText, RECONNECT_DELAY_MS, type TextPayload } from './protocol.js';

/**
 * Connects a <chat-widget> to a PubNub chat:
 *  - registration POSTs { name, email, phone } to `tokenEndpoint`, your server,
 *    which answers { uuid, channel, requestsChannel, token, publishKey,
 *    subscribeKey, ttlMinutes }; the chat is then announced on requestsChannel,
 *    and announced again when the visitor changes their details;
 *  - messages go to the visitor's own channel, with a push payload for the admin app;
 *  - typing and "seen" travel as signals, like PubNubAdminTransport expects;
 *  - with `agentEndpoint`, every message is also POSTed there as
 *    { channel, timetoken } so a bot can reply.
 *
 *   new PubNubVisitorConnection({ tokenEndpoint: '/api/pubnub-token' }).attach(widget);
 */

export interface PubNubVisitorOptions {
  /** Your server endpoint that starts a chat and issues the visitor's token. */
  tokenEndpoint: string;
  /** Optional endpoint told about every visitor message, e.g. for an AI agent's reply. */
  agentEndpoint?: string;
  /** localStorage key for the visitor's chat. Default "pubnub-chat-session". */
  storageKey?: string;
  /** Messages loaded when the chat opens. Default 50. */
  historyCount?: number;
  /** Seconds until the inbox shows the visitor offline after closing the tab. Default 60. */
  presenceTimeout?: number;
}

const TYPING_TIMEOUT_MS = 3000;

interface ChatSession {
  uuid: string;
  channel: string;
  requestsChannel: string;
  token: string;
  publishKey: string;
  subscribeKey: string;
  name: string;
  email: string;
  phone: string;
  expiresAt: number;
  /** The details the inbox was last told about (see `detailsKey`); unset until the chat is announced. */
  announced?: string;
}

const detailsKey = (s: ChatSession) => JSON.stringify([s.name, s.email, s.phone]);

const toUser = (s: ChatSession): ChatUser => ({ id: s.uuid, name: s.name, email: s.email, phone: s.phone });

export class PubNubVisitorConnection {
  private current?: AttachedChat;

  constructor(private options: PubNubVisitorOptions) {}

  /** Wires the widget up and restores a returning visitor's chat. Returns a function that undoes it. */
  attach(widget: ChatWidget): () => void {
    this.current?.detach();
    const chat = new AttachedChat(widget, this.options);
    this.current = chat;
    return () => chat.detach();
  }
}

/** One widget's chat, from `attach` until it's detached. */
class AttachedChat {
  private pubnub: PubNubType | null = null;
  private session: ChatSession | null = null;
  private attached = true;
  /** Message id → timetoken, for "seen" receipts in both directions. */
  private timetokens = new Map<string, number>();
  private agentName = '';
  private typingTimer?: ReturnType<typeof setTimeout>;
  private lastSeenSent = 0;
  private announcing = false;
  /** Whether the current client loaded the history at least once. */
  private loaded = false;
  private readonly storageKey: string;

  constructor(
    private widget: ChatWidget,
    private options: PubNubVisitorOptions,
  ) {
    this.storageKey = options.storageKey ?? 'pubnub-chat-session';
    widget.registerHandler = this.register;
    widget.addEventListener('chat-send', this.onSend);
    widget.addEventListener('chat-typing', this.onTyping);
    widget.addEventListener('chat-open-change', this.sendSeen);
    document.addEventListener('visibilitychange', this.sendSeen);

    // Returning visitor: restore the chat without asking for details again.
    const existing = this.readSession();
    if (existing) {
      widget.user = toUser(existing);
      widget.messages = [];
      void this.start(existing);
    }
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    this.disconnect();
    const { widget } = this;
    widget.removeEventListener('chat-send', this.onSend);
    widget.removeEventListener('chat-typing', this.onTyping);
    widget.removeEventListener('chat-open-change', this.sendSeen);
    document.removeEventListener('visibilitychange', this.sendSeen);
    widget.registerHandler = undefined;
  }

  // ---------------------------------------------------------------- session

  private readSession() {
    const saved = readJson<ChatSession>(this.storageKey);
    if (saved && saved.expiresAt > Date.now()) return saved;
    if (saved) writeJson(this.storageKey, null);
    return null;
  }

  private register = async (values: RegisterValues): Promise<ChatUser> => {
    const { session } = this;
    if (session && session.expiresAt > Date.now()) {
      // "Change your details": same chat, new details.
      Object.assign(session, values);
      writeJson(this.storageKey, session);
      if (this.pubnub) void this.announce();
      else void this.start(session);
      return toUser(session);
    }

    const next = await this.requestSession(values);
    writeJson(this.storageKey, next);
    this.widget.messages = [];
    // The chat exists from here on, so connection problems are retried instead of failing the form.
    await this.start(next);
    return toUser(next);
  };

  private async requestSession(values: RegisterValues): Promise<ChatSession> {
    const res = await fetch(this.options.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    }).catch(() => {
      throw new Error("Couldn't reach the chat server. Check your connection and try again.");
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Could not start the chat.');
    return {
      uuid: json.uuid,
      channel: json.channel,
      requestsChannel: json.requestsChannel,
      token: json.token,
      publishKey: json.publishKey,
      subscribeKey: json.subscribeKey,
      ...values,
      expiresAt: Date.now() + json.ttlMinutes * 60_000,
    };
  }

  // ---------------------------------------------------------------- connection

  private start(next: ChatSession) {
    this.session = next;
    return connectWithRetry(
      () => this.connect(next),
      () => this.attached && this.session === next && !this.pubnub,
    );
  }

  private async connect(next: ChatSession) {
    this.disconnect();
    // Loaded on demand so pages don't download the SDK until a chat starts.
    const { default: PubNub } = await import('pubnub');
    if (!this.attached || this.session !== next || this.pubnub) return;
    const presenceTimeout = this.options.presenceTimeout ?? 60;
    const client = new PubNub({
      userId: next.uuid,
      publishKey: next.publishKey,
      subscribeKey: next.subscribeKey,
      presenceTimeout,
      heartbeatInterval: Math.max(1, Math.floor(presenceTimeout / 2) - 1),
    });
    client.setToken(next.token);
    this.pubnub = client;

    client.addListener({
      message: (e) => {
        const payload = e.channel === next.channel && readText(e.message, e.publisher);
        if (payload) this.onMessage(this.toMessage(payload, e.timetoken));
      },
      signal: (e) => {
        if (e.channel === next.channel && e.publisher !== next.uuid) this.onSignal(e.message as { typing?: boolean; seenUpTo?: number });
      },
      status: (e) => {
        if (this.pubnub === client) this.onStatus(client, next, e);
      },
    });

    client.subscribe({ channels: [next.channel] });
    void this.announce();
    await this.loadHistory(client, next);
  }

  private disconnect() {
    this.pubnub?.unsubscribeAll();
    this.pubnub?.destroy();
    this.pubnub = null;
    clearTimeout(this.typingTimer);
    this.widget.typing = '';
    this.timetokens.clear();
    this.lastSeenSent = 0;
    this.loaded = false;
  }

  private onStatus(client: PubNubType, session: ChatSession, e: { category?: string; error?: unknown }) {
    if (isConnected(e)) {
      // Covers what was sent before the subscription was up.
      void this.loadHistory(client, session);
      void this.announce();
    } else if (isAccessDenied(e)) {
      // The token expired or was revoked: go back to the form to start a new chat.
      this.disconnect();
      this.session = null;
      writeJson(this.storageKey, null);
      this.widget.messages = [];
      this.widget.user = null;
    } else if (isSubscriptionLost(e)) {
      setTimeout(() => this.pubnub === client && client.reconnect(), RECONNECT_DELAY_MS);
    }
  }

  private async loadHistory(client: PubNubType, session: ChatSession) {
    try {
      const history = await client.fetchMessages({ channels: [session.channel], count: this.options.historyCount ?? 50 });
      if (this.pubnub !== client) return;
      // By id, since two copies of a bot's reply share theirs.
      const messages = new Map<string, ChatMessageData>();
      for (const item of history.channels[session.channel] ?? []) {
        const payload = readText(item.message, item.uuid);
        if (!payload) continue;
        const message = this.toMessage(payload, item.timetoken);
        messages.set(message.id, message);
      }
      mergeHistory(this.widget, [...messages.values()], !this.loaded);
      this.loaded = true;
      this.sendSeen();
    } catch {
      // Message persistence may be off on the keyset.
    }
  }

  /** Tells the inbox about the chat or its new details. Does nothing if it already knows, so call it freely. */
  private async announce() {
    const current = this.session;
    if (!this.pubnub || !current || this.announcing) return;
    this.announcing = true;
    try {
      while (this.session === current && this.pubnub && current.announced !== detailsKey(current)) {
        const details = detailsKey(current);
        await this.pubnub.publish({
          channel: current.requestsChannel,
          message: {
            type: 'chat_started',
            uuid: current.uuid,
            channel: current.channel,
            name: current.name,
            email: current.email,
            phone: current.phone,
            ts: Date.now(),
            // Only a new chat is worth a push notification.
            ...(!current.announced && { pn_fcm: adminPushPayload(current.name, 'Started a new conversation', current.channel) }),
          },
        });
        current.announced = details;
        if (this.session === current) writeJson(this.storageKey, current);
      }
    } catch (err) {
      // Tried again on the next connection or message.
      console.error('Could not announce chat', err);
    } finally {
      this.announcing = false;
    }
  }

  // ---------------------------------------------------------------- incoming

  private toMessage(payload: TextPayload, timetoken: string | number): ChatMessageData {
    const id = payload.id ?? String(timetoken);
    this.timetokens.set(id, Number(timetoken));
    const mine = payload.sender === this.session?.uuid;
    if (!mine && payload.name) this.agentName = payload.name;
    return {
      id,
      authorId: payload.sender,
      author: payload.name || (mine ? this.session!.name : 'Agent'),
      text: payload.text,
      ts: payload.ts ?? Math.floor(Number(timetoken) / 10_000),
      status: mine ? 'sent' : undefined,
    };
  }

  private onMessage(message: ChatMessageData) {
    const { widget } = this;
    if (widget.messages.some((m) => m.id === message.id)) {
      if (message.status) advanceStatus(widget, message.id, message.status);
      return;
    }
    widget.typing = '';
    widget.addMessage(message);
    this.sendSeen();
  }

  private onSignal(payload: { typing?: boolean; seenUpTo?: number } | null) {
    const { widget } = this;
    if (typeof payload?.typing === 'boolean') {
      clearTimeout(this.typingTimer);
      widget.typing = payload.typing ? this.agentName || 'Agent' : '';
      if (payload.typing) this.typingTimer = setTimeout(() => (widget.typing = ''), TYPING_TIMEOUT_MS);
    }
    if (typeof payload?.seenUpTo === 'number') this.markSeenUpTo(payload.seenUpTo);
  }

  private markSeenUpTo(seenUpTo: number) {
    this.widget.messages = this.widget.messages.map((m) =>
      m.authorId === this.session?.uuid && (this.timetokens.get(m.id) ?? Infinity) <= seenUpTo ? { ...m, status: 'seen' } : m,
    );
  }

  // ---------------------------------------------------------------- outgoing

  /** Tells the agent we've read their latest message, when the chat is actually visible. */
  private sendSeen = () => {
    const { pubnub, session, widget } = this;
    if (!pubnub || !session || !widget.open || document.visibilityState !== 'visible') return;
    const latest = Math.max(
      0,
      ...widget.messages.filter((m) => m.authorId !== session.uuid).map((m) => this.timetokens.get(m.id) ?? 0),
    );
    if (latest <= this.lastSeenSent) return;
    this.lastSeenSent = latest;
    pubnub.signal({ channel: session.channel, message: { seenUpTo: latest } }).catch(() => {});
  };

  private onTyping = (e: Event) => {
    const { typing } = (e as CustomEvent<{ typing: boolean }>).detail;
    if (!this.pubnub || !this.session) return;
    this.pubnub.signal({ channel: this.session.channel, message: { typing } }).catch(() => {});
  };

  private onSend = async (e: Event) => {
    const { widget } = this;
    const message = (e as CustomEvent<ChatMessageData>).detail;
    // Still connecting, or the last attempt failed: don't wait for the next retry.
    if (this.session && !this.pubnub) await this.connect(this.session).catch((err) => console.error('Could not connect the chat', err));
    const { pubnub, session } = this;
    if (!pubnub || !session) return advanceStatus(widget, message.id, 'failed');
    void this.announce();
    const payload: TextPayload = {
      type: 'text',
      id: message.id,
      text: message.text,
      sender: session.uuid,
      name: session.name,
      ts: message.ts,
    };
    try {
      const res = await pubnub.publish({
        channel: session.channel,
        message: { ...payload, pn_fcm: adminPushPayload(session.name, message.text, session.channel) },
      });
      this.timetokens.set(message.id, Number(res.timetoken));
      advanceStatus(widget, message.id, 'sent');
      this.notifyAgent(session.channel, String(res.timetoken));
    } catch (err) {
      console.error('Publish failed', err);
      advanceStatus(widget, message.id, 'failed');
    }
  };

  /** Lets a bot answer if it can; its reply arrives like any agent message. */
  private notifyAgent(channel: string, timetoken: string) {
    const { agentEndpoint } = this.options;
    if (!agentEndpoint) return;
    fetch(agentEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, timetoken }),
      keepalive: true,
    }).catch(() => {});
  }
}
