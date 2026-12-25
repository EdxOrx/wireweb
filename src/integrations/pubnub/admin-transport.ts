import type PubNubType from 'pubnub';
import type { AdminCredentials, AdminSession, AdminTransport, TransportEvents, VisitorInfo, WireMessage } from '../../admin/types.js';
import { Emitter } from '../../admin/transports/emitter.js';
import {
  ADMIN_ID,
  isAccessDenied,
  isConnected,
  isStarted,
  isSubscriptionLost,
  isText,
  RECONNECT_DELAY_MS,
  REQUESTS_CHANNEL,
  type StartedPayload,
  type TextPayload,
} from './protocol.js';

/**
 * Connects the agent inbox (<admin-app>) to a PubNub chat, the counterpart of PubNubVisitorConnection:
 *
 *   GET  tokenEndpoint           Bearer <admin key>  → { token, publishKey, subscribeKey, ttlMinutes }
 *   chat.requests                { type: 'chat_started', uuid, channel, name, email, phone, ts }
 *   chat.<visitor uuid>          { type: 'text', text, sender, name, ts, id? }
 *   signals on the chat channel  { typing: boolean } | { seenUpTo: timetoken }
 *
 * `tokenEndpoint` is your server, which checks the admin key and issues a PubNub token.
 *
 *   app.transport = new PubNubAdminTransport({ tokenEndpoint: '/api/admin-token' });
 */

export interface PubNubAdminOptions {
  /** Your server endpoint that checks the admin key and issues the admin's token. */
  tokenEndpoint: string;
  /** Where visitors announce new chats. Default 'chat.requests'. */
  requestsChannel?: string;
}

const PRESENCE_SETTLE_MS = 2000;

interface PubNubSession extends AdminSession {
  token: string;
  publishKey: string;
  subscribeKey: string;
  expiresAt: number;
}

/** PubNub timetokens are 100ns ticks; Number() loses a little precision, enough for ordering. */
const ttToMs = (tt: number) => Math.floor(tt / 10_000);

function toWire(channel: string, payload: TextPayload, timetoken: string | number): WireMessage {
  const seq = Number(timetoken);
  return {
    id: payload.id ?? String(timetoken),
    channel,
    authorId: payload.sender,
    author: payload.name || (payload.sender === ADMIN_ID ? 'Agent' : 'Visitor'),
    text: payload.text,
    ts: payload.ts ?? ttToMs(seq),
    seq,
    status: payload.sender === ADMIN_ID ? 'sent' : undefined,
  };
}

function toVisitor(payload: StartedPayload, timetoken?: string | number): VisitorInfo {
  return {
    visitorId: payload.uuid,
    channel: payload.channel,
    name: payload.name || 'Visitor',
    email: payload.email ?? '',
    phone: payload.phone ?? '',
    startedAt: payload.ts ?? (timetoken ? ttToMs(Number(timetoken)) : Date.now()),
  };
}

export class PubNubAdminTransport implements AdminTransport {
  readonly adminId = ADMIN_ID;

  private pubnub: PubNubType | null = null;
  private events = new Emitter();
  private watched = new Set<string>();
  private requestsChannel: string;
  /** Bumped by every connect and sign-out; an async step that resumes under another one was superseded. */
  private generation = 0;

  constructor(private options: PubNubAdminOptions) {
    this.requestsChannel = options.requestsChannel ?? REQUESTS_CHANNEL;
  }

  on<K extends keyof TransportEvents>(type: K, listener: TransportEvents[K]) {
    return this.events.on(type, listener);
  }

  private emit<K extends keyof TransportEvents>(type: K, ...args: Parameters<TransportEvents[K]>) {
    this.events.emit(type, ...args);
  }

  async signIn({ key }: AdminCredentials): Promise<PubNubSession> {
    const gen = ++this.generation;
    let res: Response;
    try {
      res = await fetch(this.options.tokenEndpoint, { headers: { Authorization: `Bearer ${key}` } });
    } catch {
      throw new Error("Couldn't reach the chat server. Check your connection and try again.");
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error("That admin key isn't valid.");
    if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);

    const session: PubNubSession = {
      token: data.token,
      publishKey: data.publishKey,
      subscribeKey: data.subscribeKey,
      expiresAt: Date.now() + (data.ttlMinutes ?? 60) * 60_000,
    };
    this.assertCurrent(gen);
    await this.resume(session);
    return session;
  }

  async resume(session: AdminSession) {
    const { token, publishKey, subscribeKey } = session as PubNubSession;
    this.signOut();
    const gen = this.generation;
    // Loaded on demand so the sign-in screen doesn't download the SDK.
    const { default: PubNub } = await import('pubnub');
    this.assertCurrent(gen);
    const pubnub = new PubNub({ publishKey, subscribeKey, userId: ADMIN_ID });
    pubnub.setToken(token);
    pubnub.addListener({
      message: (e) => {
        if (e.channel === this.requestsChannel) {
          if (isStarted(e.message)) this.emit('visitor', toVisitor(e.message, e.timetoken));
        } else if (isText(e.message)) {
          this.emit('message', toWire(e.channel, e.message, e.timetoken));
        }
      },
      signal: (e) => {
        if (e.publisher === ADMIN_ID) return;
        const payload = e.message as { typing?: boolean; seenUpTo?: number };
        if (typeof payload?.typing === 'boolean') this.emit('typing', { channel: e.channel, typing: payload.typing });
        if (typeof payload?.seenUpTo === 'number') this.emit('seen', { channel: e.channel, seq: payload.seenUpTo });
      },
      presence: (e) => {
        if (e.action !== 'join' && e.action !== 'leave' && e.action !== 'timeout') return;
        if (!('uuid' in e) || e.uuid === ADMIN_ID) return;
        this.emit('presence', { channel: e.channel, online: e.action === 'join' });
      },
      status: (e) => {
        if (this.pubnub !== pubnub) return;
        if (isConnected(e)) {
          this.emit('connection', { state: 'connected' });
        } else if (isAccessDenied(e)) {
          this.emit('connection', { state: 'denied' });
        } else if (isSubscriptionLost(e)) {
          this.emit('connection', { state: 'reconnecting' });
          setTimeout(() => this.pubnub === pubnub && pubnub.reconnect(), RECONNECT_DELAY_MS);
        } else if (e.category === 'PNNetworkDownCategory' || e.category === 'PNNetworkIssuesCategory') {
          this.emit('connection', { state: 'reconnecting' });
        }
      },
    });
    this.pubnub = pubnub;
    pubnub.subscribe({ channels: [this.requestsChannel] });
  }

  signOut() {
    this.generation++;
    this.pubnub?.unsubscribeAll();
    this.pubnub?.destroy();
    this.pubnub = null;
    this.watched.clear();
  }

  async recentVisitors(): Promise<VisitorInfo[]> {
    // Needs Message Persistence on the keyset; without it only live chats show up.
    try {
      const res = await this.client.fetchMessages({ channels: [this.requestsChannel], count: 100 });
      return (res.channels[this.requestsChannel] ?? [])
        .filter((item) => isStarted(item.message))
        .map((item) => toVisitor(item.message as unknown as StartedPayload, item.timetoken));
    } catch {
      return [];
    }
  }

  async history(channels: string[], perChannel: number): Promise<WireMessage[]> {
    const out: WireMessage[] = [];
    // Up to 500 channels per call, 25 messages each when more than one.
    for (let i = 0; i < channels.length; i += 500) {
      const batch = channels.slice(i, i + 500);
      try {
        const res = await this.client.fetchMessages({
          channels: batch,
          count: batch.length > 1 ? Math.min(perChannel, 25) : perChannel,
        });
        for (const [channel, items] of Object.entries(res.channels)) {
          for (const item of items) {
            if (isText(item.message)) out.push(toWire(channel, item.message as unknown as TextPayload, item.timetoken));
          }
        }
      } catch (err) {
        console.warn('Could not load history', err);
      }
    }
    return out.sort((a, b) => a.seq - b.seq);
  }

  watch(channels: string[]) {
    const added = channels.filter((c) => !this.watched.has(c));
    if (!added.length) return;
    added.forEach((c) => this.watched.add(c));
    const { client } = this;
    client.subscribe({ channels: added, withPresence: true });
    // Who is online right now. With Presence off on the keyset, hereNow still answers, just with
    // nobody in any channel, not even us. So the result only counts when it lists the admin;
    // otherwise no pill shows instead of a wrong 'Offline'. The wait lets our own join register.
    setTimeout(() => {
      if (this.pubnub !== client) return;
      client
        .hereNow({ channels: added, includeUUIDs: true })
        .then((res) => {
          for (const channel of added) {
            const occupants = res.channels[channel]?.occupants ?? [];
            if (!occupants.some((o) => o.uuid === ADMIN_ID)) continue;
            this.emit('presence', { channel, online: occupants.some((o) => o.uuid !== ADMIN_ID) });
          }
        })
        .catch(() => {});
    }, PRESENCE_SETTLE_MS);
  }

  async send(channel: string, { id, text, author }: { id: string; text: string; author: string }) {
    const payload: TextPayload = { type: 'text', id, text, sender: ADMIN_ID, name: author, ts: Date.now() };
    const res = await this.client.publish({ channel, message: payload as unknown as PubNubType.Payload });
    return toWire(channel, payload, res.timetoken);
  }

  setTyping(channel: string, typing: boolean) {
    this.client.signal({ channel, message: { typing } }).catch(() => {});
  }

  markSeen(channel: string, seq: number) {
    this.client.signal({ channel, message: { seenUpTo: seq } }).catch(() => {});
  }

  private assertCurrent(gen: number) {
    if (gen !== this.generation) throw new Error('The connection was closed.');
  }

  private get client() {
    if (!this.pubnub) throw new Error('Not signed in.');
    return this.pubnub;
  }
}
