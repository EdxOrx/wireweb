import type PubNubType from 'pubnub';
import type { ChatMessageData, ChatUser, ChatWidget, RegisterValues } from '../../components/index.js';
import { advanceStatus, connectWithRetry, mergeHistory, readJson, writeJson } from '../shared.js';
import { adminPushPayload, isAccessDenied, isConnected, isSubscriptionLost, isText, RECONNECT_DELAY_MS, type TextPayload } from './protocol.js';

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
  private detachCurrent?: () => void;

  constructor(private options: PubNubVisitorOptions) {}

  /** Wires the widget up and restores a returning visitor's chat. Returns a function that undoes it. */
  attach(widget: ChatWidget): () => void {
    this.detachCurrent?.();
    const { tokenEndpoint, agentEndpoint, storageKey = 'pubnub-chat-session', historyCount = 50 } = this.options;
    const presenceTimeout = this.options.presenceTimeout ?? 60;
    let pubnub: PubNubType | null = null;
    let session: ChatSession | null = null;
    let attached = true;
    /** Message id → timetoken, for "seen" receipts in both directions. */
    const timetokens = new Map<string, number>();
    let agentName = '';
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    let lastSeenSent = 0;
    let announcing = false;

    const readSession = () => {
      const saved = readJson<ChatSession>(storageKey);
      if (saved && saved.expiresAt > Date.now()) return saved;
      if (saved) writeJson(storageKey, null);
      return null;
    };

    const toMessage = (payload: TextPayload, timetoken: string | number): ChatMessageData => {
      const id = payload.id ?? String(timetoken);
      timetokens.set(id, Number(timetoken));
      const mine = payload.sender === session?.uuid;
      if (!mine && payload.name) agentName = payload.name;
      return {
        id,
        authorId: payload.sender,
        author: payload.name || (mine ? session!.name : 'Agent'),
        text: payload.text,
        ts: payload.ts ?? Math.floor(Number(timetoken) / 10_000),
        status: mine ? 'sent' : undefined,
      };
    };

    /** Tells the agent we've read their latest message, when the chat is actually visible. */
    const sendSeen = () => {
      if (!pubnub || !session || !widget.open || document.visibilityState !== 'visible') return;
      const latest = Math.max(
        0,
        ...widget.messages.filter((m) => m.authorId !== session!.uuid).map((m) => timetokens.get(m.id) ?? 0),
      );
      if (latest <= lastSeenSent) return;
      lastSeenSent = latest;
      pubnub.signal({ channel: session.channel, message: { seenUpTo: latest } }).catch(() => {});
    };

    const markSeenUpTo = (seenUpTo: number) => {
      widget.messages = widget.messages.map((m) =>
        m.authorId === session?.uuid && (timetokens.get(m.id) ?? Infinity) <= seenUpTo ? { ...m, status: 'seen' } : m,
      );
    };

    const disconnect = () => {
      pubnub?.unsubscribeAll();
      pubnub?.destroy();
      pubnub = null;
      clearTimeout(typingTimer);
      widget.typing = '';
      timetokens.clear();
      lastSeenSent = 0;
    };

    /** Tells the inbox about the chat or its new details. Does nothing if it already knows, so call it freely. */
    const announce = async () => {
      const current = session;
      if (!pubnub || !current || announcing) return;
      announcing = true;
      try {
        while (session === current && pubnub && current.announced !== detailsKey(current)) {
          const details = detailsKey(current);
          await pubnub.publish({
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
          if (session === current) writeJson(storageKey, current);
        }
      } catch (err) {
        // Tried again on the next connection or message.
        console.error('Could not announce chat', err);
      } finally {
        announcing = false;
      }
    };

    const connect = async (next: ChatSession) => {
      disconnect();
      // Loaded on demand so pages don't download the SDK until a chat starts.
      const { default: PubNub } = await import('pubnub');
      if (!attached || session !== next || pubnub) return;
      const client = new PubNub({
        userId: next.uuid,
        publishKey: next.publishKey,
        subscribeKey: next.subscribeKey,
        presenceTimeout,
        heartbeatInterval: Math.max(1, Math.floor(presenceTimeout / 2) - 1),
      });
      client.setToken(next.token);
      pubnub = client;

      let loaded = false;
      const loadHistory = async () => {
        try {
          const history = await client.fetchMessages({ channels: [next.channel], count: historyCount });
          if (pubnub !== client) return;
          const messages = (history.channels[next.channel] ?? [])
            .filter((item) => isText(item.message))
            .map((item) => toMessage(item.message as unknown as TextPayload, item.timetoken));
          mergeHistory(widget, messages, !loaded);
          loaded = true;
          sendSeen();
        } catch {
          // Message persistence may be off on the keyset.
        }
      };

      client.addListener({
        message: (e) => {
          if (e.channel !== next.channel || !isText(e.message)) return;
          const message = toMessage(e.message, e.timetoken);
          if (widget.messages.some((m) => m.id === message.id)) advanceStatus(widget, message.id, 'sent');
          else {
            widget.typing = '';
            widget.addMessage(message);
            sendSeen();
          }
        },
        signal: (e) => {
          if (e.channel !== next.channel || e.publisher === next.uuid) return;
          const payload = e.message as { typing?: boolean; seenUpTo?: number };
          if (typeof payload?.typing === 'boolean') {
            clearTimeout(typingTimer);
            widget.typing = payload.typing ? agentName || 'Agent' : '';
            if (payload.typing) typingTimer = setTimeout(() => (widget.typing = ''), TYPING_TIMEOUT_MS);
          }
          if (typeof payload?.seenUpTo === 'number') markSeenUpTo(payload.seenUpTo);
        },
        status: (e) => {
          if (pubnub !== client) return;
          if (isConnected(e)) {
            // Covers what was sent before the subscription was up.
            void loadHistory();
            void announce();
          } else if (isAccessDenied(e)) {
            // The token expired or was revoked: go back to the form to start a new chat.
            disconnect();
            session = null;
            writeJson(storageKey, null);
            widget.messages = [];
            widget.user = null;
          } else if (isSubscriptionLost(e)) {
            setTimeout(() => pubnub === client && client.reconnect(), RECONNECT_DELAY_MS);
          }
        },
      });

      client.subscribe({ channels: [next.channel] });
      void announce();
      await loadHistory();
    };

    const start = (next: ChatSession) => {
      session = next;
      return connectWithRetry(
        () => connect(next),
        () => attached && session === next && !pubnub,
      );
    };

    widget.registerHandler = async (values: RegisterValues) => {
      if (session && session.expiresAt > Date.now()) {
        // "Change your details": same chat, new details.
        Object.assign(session, values);
        writeJson(storageKey, session);
        if (pubnub) void announce();
        else void start(session);
        return toUser(session);
      }

      const res = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      }).catch(() => {
        throw new Error("Couldn't reach the chat server. Check your connection and try again.");
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not start the chat.');

      const next: ChatSession = {
        uuid: json.uuid,
        channel: json.channel,
        requestsChannel: json.requestsChannel,
        token: json.token,
        publishKey: json.publishKey,
        subscribeKey: json.subscribeKey,
        ...values,
        expiresAt: Date.now() + json.ttlMinutes * 60_000,
      };
      writeJson(storageKey, next);
      widget.messages = [];
      // The chat exists from here on, so connection problems are retried instead of failing the form.
      await start(next);
      return toUser(next);
    };

    const onSend = async (e: Event) => {
      const message = (e as CustomEvent<ChatMessageData>).detail;
      // Still connecting, or the last attempt failed: don't wait for the next retry.
      if (session && !pubnub) await connect(session).catch((err) => console.error('Could not connect the chat', err));
      if (!pubnub || !session) return advanceStatus(widget, message.id, 'failed');
      void announce();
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
        timetokens.set(message.id, Number(res.timetoken));
        advanceStatus(widget, message.id, 'sent');
        // Lets a bot answer if it can; its reply arrives like any agent message.
        if (agentEndpoint) {
          fetch(agentEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: session.channel, timetoken: String(res.timetoken) }),
            keepalive: true,
          }).catch(() => {});
        }
      } catch (err) {
        console.error('Publish failed', err);
        advanceStatus(widget, message.id, 'failed');
      }
    };

    const onTyping = (e: Event) => {
      const { typing } = (e as CustomEvent<{ typing: boolean }>).detail;
      if (!pubnub || !session) return;
      pubnub.signal({ channel: session.channel, message: { typing } }).catch(() => {});
    };

    widget.addEventListener('chat-send', onSend);
    widget.addEventListener('chat-typing', onTyping);
    widget.addEventListener('chat-open-change', sendSeen);
    document.addEventListener('visibilitychange', sendSeen);

    // Returning visitor: restore the chat without asking for details again.
    const existing = readSession();
    if (existing) {
      widget.user = toUser(existing);
      widget.messages = [];
      void start(existing);
    }

    const detach = () => {
      if (!attached) return;
      attached = false;
      disconnect();
      widget.removeEventListener('chat-send', onSend);
      widget.removeEventListener('chat-typing', onTyping);
      widget.removeEventListener('chat-open-change', sendSeen);
      document.removeEventListener('visibilitychange', sendSeen);
      widget.registerHandler = undefined;
      if (this.detachCurrent === detach) this.detachCurrent = undefined;
    };
    return (this.detachCurrent = detach);
  }
}
