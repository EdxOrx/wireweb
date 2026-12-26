import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { uid } from '../components/shared/utils.js';
import type { MessageStatus } from '../components/index.js';
import type {
  AdminCredentials,
  AdminSession,
  AdminTransport,
  ConnectionState,
  InboxConversation,
  VisitorInfo,
  WireMessage,
} from './types.js';

/**
 * All inbox state and behavior, independent of the UI and of the provider:
 *
 *  - conversations are keyed by email, so a returning visitor's new sessions
 *    (new channels) merge into one thread; replies go to the latest channel;
 *  - known visitors and per-conversation read positions persist in
 *    localStorage, the signed-in session in sessionStorage (never the admin key),
 *    all under `storageKey`;
 *  - a conversation is unread when it has visitor messages newer than the
 *    last one the agent read; opening it sends a "seen" receipt;
 *  - the full history of a conversation loads when it is first opened;
 *  - every reconnection reloads recent chats and messages, to catch up on missed ones.
 */

/** Storage keys under a prefix, so several inboxes on one site (e.g. one per backend) don't mix. */
const storageKeys = (prefix: string) => ({
  visitors: `${prefix}.visitors`,
  lastRead: `${prefix}.last-read`,
  prefs: `${prefix}.prefs`,
  session: `${prefix}.session`,
});
const TYPING_TIMEOUT_MS = 3000;
const LAST_READ_WRITE_DELAY_MS = 1000;
const VISITOR_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_KNOWN_VISITORS = 200;
const PREVIEW_HISTORY = 25;
const FULL_HISTORY = 100;
/** Wait before retrying a failed load; doubles up to the maximum. */
const RETRY_MS = 5000;
const MAX_RETRY_MS = 60_000;
const PALETTE = ['#0d6b5c', '#7a4fb5', '#b8542a', '#2f6db5', '#8a6a12', '#a83f68', '#3c7d3a', '#5a5f9e'];
const STATUS_RANK: Record<MessageStatus, number> = { failed: 0, sending: 1, sent: 2, seen: 3 };

export type InboxPhase = 'signed-out' | 'signing-in' | 'ready';

export interface AdminPrefs {
  name: string;
  email?: string;
}

interface Conversation {
  id: string;
  visitors: VisitorInfo[];
  messages: Map<string, WireMessage>;
  lastRead: number;
  seenUpTo: number;
  seenSent: number;
  typing: boolean;
  typingTimer?: ReturnType<typeof setTimeout>;
  fullHistory: boolean;
  loadingHistory?: boolean;
  /** Cached UI view and sorted messages; cleared by `invalidate`. */
  view?: InboxConversation;
  sorted?: WireMessage[];
}

const read = <T>(storage: Storage, key: string, fallback: T): T => {
  try {
    return JSON.parse(storage.getItem(key) ?? '') ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (storage: Storage, key: string, value: unknown) => {
  try {
    if (value === undefined) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the inbox still works for this session.
  }
};
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
const conversationKey = (v: VisitorInfo) => (v.email ? `email:${v.email.toLowerCase()}` : `channel:${v.channel}`);
const latest = (c: Conversation) => c.visitors[c.visitors.length - 1];
/** The visitors worth remembering: the most recent ones, started within the retention window. */
const prune = (visitors: VisitorInfo[], now = Date.now()) =>
  visitors
    .filter((v) => now - v.startedAt < VISITOR_RETENTION_MS)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_KNOWN_VISITORS);
/** One entry per channel: its last details, and when it first started. */
const latestPerChannel = (visitors: VisitorInfo[]) => {
  const byChannel = new Map<string, VisitorInfo>();
  for (const v of visitors) {
    const startedAt = Math.min(v.startedAt, byChannel.get(v.channel)?.startedAt ?? Infinity);
    byChannel.set(v.channel, { ...v, startedAt });
  }
  return [...byChannel.values()];
};

export class InboxController implements ReactiveController {
  phase: InboxPhase = 'signed-out';
  error = '';
  connection: ConnectionState | null = null;
  me = { id: '', name: '' };
  activeId: string | null = null;
  /**
   * Prefix of the storage keys. Give each inbox on the same site its own
   * (e.g. one per backend), and set it before the transport.
   */
  storageKey = 'chat-admin';
  /** Called for things worth a toast: new chats, new messages elsewhere. */
  onNotify?: (text: string) => void;

  private transport?: AdminTransport;
  private conversations = new Map<string, Conversation>();
  private byChannel = new Map<string, string>();
  private online = new Map<string, boolean>();
  private unsubscribe: (() => void)[] = [];
  private connected = false;
  /** The transport connected while the inbox was still loading, so something may have been missed. */
  private refreshAfterLoad = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retryDelay = RETRY_MS;
  /** Channels whose history loaded, and the newest `seq` it had: catching up starts there. */
  private synced = new Set<string>();
  private syncedUpTo = 0;
  /**
   * Bumped by every sign-in, restore and reset. An async step that resumes
   * under a different generation was superseded and must not touch state.
   */
  private generation = 0;
  private listCache?: InboxConversation[];
  /** The channel last told the agent is typing, until told they stopped. */
  private typingChannel?: string;
  /** Read positions by conversation, read from storage once and written back debounced. */
  private lastReadMap?: Record<string, number>;
  private lastReadTimer?: ReturnType<typeof setTimeout>;

  constructor(private host: ReactiveControllerHost) {
    host.addController(this);
  }

  hostConnected() {
    this.connected = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.restore();
  }

  hostDisconnected() {
    this.connected = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.flushLastRead();
    this.detach();
    this.disconnectTransport();
    // Clears the typing timers; hostConnected restores the session from storage.
    this.reset();
  }

  /** Swaps the provider. Disconnects from the previous one. */
  setTransport(transport: AdminTransport | undefined) {
    if (transport === this.transport) return;
    this.detach();
    this.disconnectTransport();
    this.transport = transport;
    this.reset();
    if (this.connected) void this.restore();
  }

  get prefs(): AdminPrefs {
    return read(localStorage, this.keys.prefs, { name: '' });
  }

  async signIn(credentials: AdminCredentials) {
    const transport = this.transport;
    if (!transport) return;
    const gen = ++this.generation;
    this.phase = 'signing-in';
    this.error = '';
    this.update();
    try {
      const session = await transport.signIn(credentials);
      if (gen !== this.generation) return;
      this.me = { id: transport.adminId, name: credentials.name.trim() || transport.displayName || 'Agent' };
      write(sessionStorage, this.keys.session, { session, me: this.me });
      write(localStorage, this.keys.prefs, { name: credentials.name.trim(), email: credentials.email });
      await this.load(gen);
    } catch (err) {
      if (gen !== this.generation) return;
      this.phase = 'signed-out';
      this.error = err instanceof Error ? err.message : 'Could not sign in.';
      this.update();
    }
  }

  signOut(reason = '') {
    this.detach();
    this.transport?.signOut();
    write(sessionStorage, this.keys.session, undefined);
    this.reset();
    this.error = reason;
    this.update();
  }

  /** The conversations as the UI shows them, newest activity first. */
  get list(): InboxConversation[] {
    return (this.listCache ??= [...this.conversations.values()]
      .map((c) => this.view(c))
      .sort((a, b) => b.updatedAt - a.updatedAt));
  }

  get active(): InboxConversation | null {
    const c = this.activeId ? this.conversations.get(this.activeId) : undefined;
    return c ? this.view(c) : null;
  }

  async select(id: string | null) {
    this.activeId = id;
    const c = id ? this.conversations.get(id) : undefined;
    this.update();
    if (!c) return;
    this.markRead(c);
    await this.loadFullHistory(c);
  }

  private async loadFullHistory(c: Conversation) {
    if (c.fullHistory || c.loadingHistory || !this.transport) return;
    const gen = this.generation;
    c.loadingHistory = true;
    try {
      const history = await this.transport.history(c.visitors.map((v) => v.channel), FULL_HISTORY);
      if (gen !== this.generation) return;
      history.forEach((m) => this.addMessage(m, false));
      c.fullHistory = true;
      this.update();
    } catch (err) {
      // Not fatal: the preview is still there, and the next open retries.
      console.error('Could not load the conversation history', err);
    } finally {
      c.loadingHistory = false;
    }
  }

  markUnread(id: string) {
    const c = this.conversations.get(id);
    const lastVisitor = c && this.lastVisitorMessage(c);
    if (!c || !lastVisitor) return;
    c.lastRead = lastVisitor.seq - 1;
    this.invalidate(c);
    this.persistLastRead();
    if (this.activeId === id) this.activeId = null;
    this.update();
  }

  async send(text: string) {
    const c = this.activeId ? this.conversations.get(this.activeId) : undefined;
    if (!c || !this.transport) return;
    const channel = latest(c).channel;
    const id = uid();
    // Only the backend knows its `seq` scale: until it answers, share the last message's, which sorts after it.
    const seq = Math.max(0, ...[...c.messages.values()].map((m) => m.seq));
    this.addMessage(
      { id, channel, authorId: this.me.id, author: this.me.name, text, ts: Date.now(), seq, status: 'sending' },
      false,
    );
    this.update();
    try {
      const sent = await this.transport.send(channel, { id, text, author: this.me.name });
      // The backend may store it under its own id, which then replaces ours.
      if (sent.id !== id) this.conversationOf(channel)?.messages.delete(id);
      this.addMessage(sent, false);
    } catch (err) {
      console.error('Send failed', err);
      const current = this.conversationOf(channel);
      const failed = current?.messages.get(id);
      if (current && failed) {
        current.messages.set(id, { ...failed, status: 'failed' });
        this.invalidate(current, true);
      }
    }
    this.update();
  }

  setTyping(typing: boolean) {
    // "Stopped" goes to whoever was told "typing": the composer reports it on
    // removal, after `activeId` has already moved to the next conversation.
    const previous = this.typingChannel;
    const c = this.activeId ? this.conversations.get(this.activeId) : undefined;
    const channel = typing && c ? latest(c).channel : undefined;
    if (previous && previous !== channel) this.transport?.setTyping(previous, false);
    if (channel) this.transport?.setTyping(channel, true);
    this.typingChannel = channel;
  }

  // ---------------------------------------------------------------- loading

  private async restore() {
    const stored = read<{ session: AdminSession; me: InboxController['me'] } | null>(sessionStorage, this.keys.session, null);
    const transport = this.transport;
    if (!transport || !stored || (stored.session.expiresAt ?? Infinity) < Date.now()) return;
    const gen = ++this.generation;
    this.phase = 'signing-in';
    this.update();
    try {
      await transport.resume(stored.session);
      if (gen !== this.generation) return;
      this.me = stored.me;
      await this.load(gen);
    } catch {
      if (gen !== this.generation) return;
      this.signOut('Your session ended. Sign in again.');
    }
  }

  private async load(gen: number) {
    const transport = this.transport!;
    this.refreshAfterLoad = false;
    this.attach(transport);
    const known = prune(read<VisitorInfo[]>(localStorage, this.keys.visitors, []));
    known.forEach((v) => this.addVisitor(v, false));
    const complete = await this.sync(transport);
    if (gen !== this.generation) return;
    this.phase = 'ready';
    this.update();
    if (!complete) this.onNotify?.("Some chats couldn't be loaded. Trying again…");
    if (this.refreshAfterLoad) void this.refresh();
  }

  /** Catches up on chats and messages missed while disconnected. */
  private async refresh() {
    const { transport, generation: gen } = this;
    if (!transport) return;
    this.refreshAfterLoad = false;
    await this.sync(transport);
    if (gen !== this.generation) return;
    // More may be missing than the preview covers: load it when each one is opened again.
    this.conversations.forEach((c) => (c.fullHistory = false));
    const active = this.activeId ? this.conversations.get(this.activeId) : undefined;
    if (active) {
      if (document.visibilityState === 'visible') this.markRead(active);
      void this.loadFullHistory(active);
    }
    this.update();
  }

  /**
   * Loads recent chats and the last messages of every known one, or just the
   * new messages where they loaded before. Resolves with whether all of it
   * worked; if not, what did load is shown and the rest is retried later.
   */
  private async sync(transport: AdminTransport): Promise<boolean> {
    const gen = this.generation;
    clearTimeout(this.retryTimer);
    let complete = true;
    const failed = (err: unknown) => {
      complete = false;
      if (gen === this.generation) console.error('Could not load the latest chats, retrying', err);
      return [];
    };

    const recent = await transport.recentVisitors().catch(failed);
    if (gen !== this.generation) return false;
    latestPerChannel(recent).forEach((v) => this.addVisitor(v, false));
    this.persistVisitors();

    const channels = [...this.byChannel.keys()];
    transport.watch(channels);
    const loaded = channels.filter((c) => this.synced.has(c));
    const fresh = channels.filter((c) => !this.synced.has(c));
    const since = this.syncedUpTo || undefined;
    const histories = await Promise.all([
      loaded.length ? transport.history(loaded, PREVIEW_HISTORY, since).catch(failed) : [],
      fresh.length ? transport.history(fresh, PREVIEW_HISTORY).catch(failed) : [],
    ]);
    if (gen !== this.generation) return false;
    const history = histories.flat();
    history.forEach((m) => this.addMessage(m, false));

    if (complete) {
      channels.forEach((c) => this.synced.add(c));
      this.syncedUpTo = history.reduce((max, m) => Math.max(max, m.seq), this.syncedUpTo);
      this.retryDelay = RETRY_MS;
    } else {
      this.retryTimer = setTimeout(() => void this.refresh(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
    }
    return complete;
  }

  /** Loads what was sent before a chat was announced, e.g. when the announcement was late. */
  private async loadPreview(channel: string) {
    const gen = this.generation;
    try {
      const history = (await this.transport?.history([channel], PREVIEW_HISTORY)) ?? [];
      if (gen !== this.generation || !history.length) return;
      history.forEach((m) => this.addMessage(m, false));
      this.update();
    } catch (err) {
      console.error('Could not load the new chat', err);
    }
  }

  private attach(transport: AdminTransport) {
    this.detach();
    this.unsubscribe = [
      transport.on('visitor', (v) => this.addVisitor(v, true)),
      transport.on('message', (m) => this.addMessage(m, true)),
      transport.on('typing', ({ channel, typing }) => this.onTyping(channel, typing)),
      transport.on('seen', ({ channel, seq }) => this.onSeen(channel, seq)),
      transport.on('presence', ({ channel, online }) => {
        this.online.set(channel, online);
        const c = this.conversationOf(channel);
        if (c) this.invalidate(c);
        this.update();
      }),
      transport.on('connection', ({ state }) => {
        this.connection = state;
        if (state === 'denied') this.signOut('Access was denied. Your session may have expired; sign in again.');
        else {
          if (state === 'connected') {
            if (this.phase === 'ready') void this.refresh();
            else this.refreshAfterLoad = true;
          }
          this.update();
        }
      }),
    ];
  }

  private detach() {
    this.unsubscribe.forEach((off) => off());
    this.unsubscribe = [];
  }

  private disconnectTransport() {
    const { transport } = this;
    if (transport?.disconnect) transport.disconnect();
    else transport?.signOut();
  }

  private reset() {
    this.generation++;
    clearTimeout(this.retryTimer);
    this.retryDelay = RETRY_MS;
    this.synced.clear();
    this.syncedUpTo = 0;
    this.conversations.forEach((c) => clearTimeout(c.typingTimer));
    this.conversations.clear();
    this.listCache = undefined;
    this.typingChannel = undefined;
    this.byChannel.clear();
    this.online.clear();
    this.activeId = null;
    this.connection = null;
    this.phase = 'signed-out';
  }

  // ---------------------------------------------------------------- events

  private addVisitor(v: VisitorInfo, live: boolean) {
    if (!v.channel) return;
    if (this.byChannel.has(v.channel)) return this.updateVisitor(v, live);
    const id = conversationKey(v);
    let c = this.conversations.get(id);
    if (!c) {
      const lastRead = this.lastReads[id] ?? 0;
      c = { id, visitors: [], messages: new Map(), lastRead, seenUpTo: 0, seenSent: 0, typing: false, fullHistory: false };
      this.conversations.set(id, c);
    }
    c.visitors.push(v);
    c.visitors.sort((a, b) => a.startedAt - b.startedAt);
    this.byChannel.set(v.channel, id);
    this.invalidate(c);
    if (!live) return;
    this.persistVisitors();
    this.transport?.watch([v.channel]);
    void this.loadPreview(v.channel);
    this.onNotify?.(`New chat from ${v.name}`);
    this.update();
  }

  /** A known chat announced again: the visitor may have changed their details. */
  private updateVisitor({ channel, name, email, phone }: VisitorInfo, live: boolean) {
    const c = this.conversationOf(channel)!;
    const index = c.visitors.findIndex((v) => v.channel === channel);
    const old = c.visitors[index];
    if (old.name === name && old.email === email && old.phone === phone) return;
    const visitor = { ...old, name, email, phone };
    const id = conversationKey(visitor);
    if (id === c.id) c.visitors[index] = visitor;
    else this.moveVisitor(c, index, visitor, id);
    this.invalidate(c);
    if (!live) return;
    this.persistVisitors();
    this.update();
  }

  /** Conversations are keyed by email, so a new email takes the chat to another conversation. */
  private moveVisitor(from: Conversation, index: number, visitor: VisitorInfo, id: string) {
    const isNew = !this.conversations.has(id);
    // The agent has this very chat open (the one replies go to), so the selection follows it.
    if (this.activeId === from.id && latest(from).channel === visitor.channel) this.activeId = id;
    from.visitors.splice(index, 1);
    this.byChannel.delete(visitor.channel);
    if (isNew) this.lastReads[id] = from.lastRead;
    this.addVisitor(visitor, false);

    const to = this.conversations.get(id)!;
    if (isNew) {
      to.seenUpTo = from.seenUpTo;
      to.seenSent = from.seenSent;
    }
    for (const [key, m] of from.messages) {
      if (m.channel !== visitor.channel) continue;
      to.messages.set(key, m);
      from.messages.delete(key);
    }
    this.invalidate(to, true);
    this.invalidate(from, true);
    if (from.visitors.length) return;
    clearTimeout(from.typingTimer);
    this.conversations.delete(from.id);
  }

  private addMessage(m: WireMessage, live: boolean) {
    const c = this.conversationOf(m.channel);
    if (!c) return;
    const existing = c.messages.get(m.id);
    // Senders choose the ids: nobody gets to replace someone else's message.
    if (existing && existing.authorId !== m.authorId) return;
    const mine = m.authorId === this.me.id;
    let status = m.status;
    if (mine) {
      // Keep the most advanced status: an echo must not undo "seen".
      if (existing?.status && (!status || STATUS_RANK[existing.status] > STATUS_RANK[status])) status = existing.status;
      // Not before it's sent: until then its `seq` is provisional.
      if (m.seq <= c.seenUpTo && status !== 'sending' && status !== 'failed') status = 'seen';
      // Replying means the agent has read the conversation.
      c.lastRead = Math.max(c.lastRead, m.seq);
    }
    c.messages.set(m.id, { ...existing, ...m, status });
    this.invalidate(c, true);
    if (!live) return;

    if (!mine) {
      c.typing = false;
      if (c.id === this.activeId && document.visibilityState === 'visible') this.markRead(c);
      else this.onNotify?.(`New message from ${latest(c).name}`);
    }
    this.update();
  }

  private onTyping(channel: string, typing: boolean) {
    const c = this.conversationOf(channel);
    if (!c) return;
    clearTimeout(c.typingTimer);
    c.typing = typing;
    this.invalidate(c);
    // Like the widget: a "typing" that is never cancelled expires.
    if (typing) c.typingTimer = setTimeout(() => this.onTyping(channel, false), TYPING_TIMEOUT_MS * 2);
    this.update();
  }

  private onSeen(channel: string, seq: number) {
    const c = this.conversationOf(channel);
    if (!c || seq <= c.seenUpTo) return;
    c.seenUpTo = seq;
    for (const [id, m] of c.messages) {
      if (m.authorId === this.me.id && m.seq <= seq && m.status === 'sent') c.messages.set(id, { ...m, status: 'seen' });
    }
    this.invalidate(c, true);
    this.update();
  }

  private onVisibility = () => {
    // The tab may be closing: don't lose a pending write.
    if (document.visibilityState === 'hidden') this.flushLastRead();
    const c = this.activeId ? this.conversations.get(this.activeId) : undefined;
    if (c && document.visibilityState === 'visible') {
      this.markRead(c);
      this.update();
    }
  };

  // ---------------------------------------------------------------- helpers

  private markRead(c: Conversation) {
    const lastVisitor = this.lastVisitorMessage(c);
    if (!lastVisitor) return;
    if (lastVisitor.seq > c.lastRead) {
      c.lastRead = lastVisitor.seq;
      this.invalidate(c);
    }
    this.persistLastRead();
    if (lastVisitor.seq > c.seenSent) {
      c.seenSent = lastVisitor.seq;
      this.transport?.markSeen(lastVisitor.channel, lastVisitor.seq);
    }
  }

  private conversationOf(channel: string) {
    return this.conversations.get(this.byChannel.get(channel) ?? '');
  }

  private lastVisitorMessage(c: Conversation) {
    let last: WireMessage | undefined;
    for (const m of c.messages.values()) {
      if (m.authorId !== this.me.id && (!last || m.seq > last.seq)) last = m;
    }
    return last;
  }

  /**
   * Drops a conversation's cached view after it changed, and its sorted
   * messages if those changed. Unchanged conversations keep their objects, so
   * the UI doesn't re-render them (or the open thread) on unrelated updates.
   */
  private invalidate(c: Conversation, messages = false) {
    c.view = undefined;
    if (messages) c.sorted = undefined;
    this.listCache = undefined;
  }

  private view(c: Conversation): InboxConversation {
    if (c.view) return c.view;
    const v = latest(c);
    const messages = (c.sorted ??= [...c.messages.values()].sort((a, b) => a.seq - b.seq));
    const lastVisitor = this.lastVisitorMessage(c);
    return (c.view = {
      id: c.id,
      name: v.name,
      email: v.email,
      phone: v.phone,
      channel: v.channel,
      color: PALETTE[Math.abs(hash(c.id)) % PALETTE.length],
      messages,
      unread: !!lastVisitor && lastVisitor.seq > c.lastRead,
      online: this.online.get(v.channel),
      typing: c.typing,
      updatedAt: messages.at(-1)?.ts ?? v.startedAt,
    });
  }

  private persistVisitors() {
    const kept = prune([...this.conversations.values()].flatMap((c) => c.visitors));
    write(localStorage, this.keys.visitors, kept);
    // Forget read positions of conversations no longer remembered.
    const keys = new Set(kept.map(conversationKey));
    const all = this.lastReads;
    Object.keys(all).forEach((id) => keys.has(id) || delete all[id]);
    this.scheduleLastReadWrite();
  }

  private get lastReads() {
    return (this.lastReadMap ??= read<Record<string, number>>(localStorage, this.keys.lastRead, {}));
  }

  private persistLastRead() {
    const all = this.lastReads;
    this.conversations.forEach((c) => (all[c.id] = c.lastRead));
    this.scheduleLastReadWrite();
  }

  private scheduleLastReadWrite() {
    this.lastReadTimer ??= setTimeout(() => this.flushLastRead(), LAST_READ_WRITE_DELAY_MS);
  }

  private flushLastRead() {
    clearTimeout(this.lastReadTimer);
    this.lastReadTimer = undefined;
    if (this.lastReadMap) write(localStorage, this.keys.lastRead, this.lastReadMap);
  }

  private get keys() {
    return storageKeys(this.storageKey);
  }

  private update() {
    this.host.requestUpdate();
  }
}
