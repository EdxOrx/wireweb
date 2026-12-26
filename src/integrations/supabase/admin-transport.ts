import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { AdminCredentials, AdminSession, AdminTransport, TransportEvents, VisitorInfo, WireMessage } from '../../admin/types.js';
import { Emitter } from '../../admin/transports/emitter.js';
import { UUID_RE } from '../shared.js';
import {
  CONVERSATION_COLUMNS,
  lazyClient,
  MESSAGE_COLUMNS,
  parseTimestamp,
  type ConversationRow,
  type MessageRow,
  type SupabaseConnectionOptions,
} from './shared.js';

/**
 * Connects the agent inbox (<admin-app>) to the Supabase chat, the same
 * database the Supabase visitor connection and the mobile app use:
 *
 *   sign-in             the email and password of a Supabase user listed in chat_admins
 *   chat_conversations  one row per chat; its id is the inbox's "channel"
 *   chat_messages       one row per message
 *   chat:admin          private Realtime channel where the database broadcasts
 *                       every new conversation and message
 *   chat_mark_read      opening a chat marks it read, shared with the mobile app's unread counts
 *
 * Typing and "seen" receipts aren't part of the Supabase setup, and online status
 * is only in the phone app, so the inbox doesn't show them.
 *
 *   app.transport = new SupabaseAdminTransport({ url, key, displayName: 'Ana', captcha });
 */

export interface SupabaseAdminOptions extends SupabaseConnectionOptions {
  /** Name shown to visitors on replies from this inbox. Defaults to "Agent". */
  displayName?: string;
}

const ADMIN_TOPIC = 'chat:admin';
const RECENT_VISITORS = 100;
const HISTORY_CONCURRENCY = 8;
/** Conversations per history query, so the ids fit in the request's URL. */
const HISTORY_BATCH = 50;
/** Rows per page when catching up; Supabase returns at most 1000 by default. */
const CATCH_UP_PAGE = 500;
/** Catching up goes back a little further, for messages that were still being saved last time. */
const CATCH_UP_OVERLAP_MS = 10_000;
/** PostgREST: it found no relationship between the tables, or several. */
const NO_RELATIONSHIP = ['PGRST200', 'PGRST201'];
/** Not the visitor connection's key, so signing in here never replaces a visitor's session (or the reverse). */
const DEFAULT_AUTH_STORAGE_KEY = 'supabase-chat-admin-auth';

interface SupabaseAdminSession extends AdminSession {
  userId: string;
}

/** Conversation ids are UUIDs; anything else isn't from this backend and would make Postgres fail. */
const isConversationId = (id: string) => UUID_RE.test(id);

const toVisitor = (row: ConversationRow): VisitorInfo => ({
  visitorId: row.visitor_id,
  channel: row.id,
  name: row.name || 'Visitor',
  email: row.email ?? '',
  phone: row.phone ?? '',
  startedAt: parseTimestamp(row.created_at),
});

export class SupabaseAdminTransport implements AdminTransport {
  readonly signInWith = 'email';
  private getClient: ReturnType<typeof lazyClient>;
  private supabase: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private userId = '';
  private events = new Emitter();
  /** Bumped by every connect and disconnect; an async step that resumes under another one was superseded. */
  private generation = 0;
  /** Settles once the previous channel, and tokens after a sign-out, are gone. */
  private cleanup: Promise<unknown> = Promise.resolve();
  /** Message ids by channel and seq, since chat_mark_read takes a message id and markSeen gets a seq. */
  private messageIds = new Map<string, string>();

  constructor(private options: SupabaseAdminOptions) {
    this.getClient = lazyClient({ ...options, authStorageKey: options.authStorageKey ?? DEFAULT_AUTH_STORAGE_KEY });
  }

  get displayName() {
    return this.options.displayName;
  }

  /** The signed-in admin. Every admin's reply counts as "mine", so other admins' replies never show as unread. */
  get adminId() {
    return this.userId;
  }

  on<K extends keyof TransportEvents>(type: K, listener: TransportEvents[K]) {
    return this.events.on(type, listener);
  }

  async signIn({ email, key }: AdminCredentials): Promise<SupabaseAdminSession> {
    const { captcha } = this.options;
    if (!email) throw new Error('Enter your admin email.');
    const gen = ++this.generation;
    const supabase = await this.client();
    await this.cleanup;

    const captchaToken = captcha ? await captcha.getToken() : undefined;
    this.assertCurrent(gen);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: key, options: { captchaToken } });
    if (error || !data.user) {
      if (error?.code === 'invalid_credentials') throw new Error('Wrong email or password.');
      throw new Error(error?.message || 'Could not sign in.');
    }
    await this.requireAdmin(supabase);
    if (gen !== this.generation) {
      // Signed out meanwhile: don't leave the new tokens behind.
      await supabase.auth.signOut({ scope: 'local' });
      this.assertCurrent(gen);
    }

    const session: SupabaseAdminSession = { userId: data.user.id };
    await this.resume(session);
    return session;
  }

  async resume(session: AdminSession) {
    const { userId } = session as SupabaseAdminSession;
    this.disconnect();
    const gen = this.generation;
    const supabase = await this.client();
    // Supabase keeps (and refreshes) the auth session itself; only reconnect when it's still the same admin.
    const {
      data: { session: auth },
    } = await supabase.auth.getSession();
    if (!auth || auth.user.id !== userId) throw new Error('Your session ended.');

    // Make sure Realtime uses the admin's session, which the private channel requires.
    await supabase.realtime.setAuth();
    // A channel that is still leaving would be handed out again for the same topic.
    await this.cleanup;
    this.assertCurrent(gen);
    this.userId = userId;
    this.channel = supabase
      .channel(ADMIN_TOPIC, { config: { private: true } })
      .on('broadcast', { event: 'conversation' }, ({ payload }) => this.events.emit('visitor', toVisitor(payload as ConversationRow)))
      .on('broadcast', { event: 'message' }, ({ payload }) => this.events.emit('message', this.toWire(payload as MessageRow)))
      .subscribe((status) => {
        if (gen !== this.generation) return;
        if (status === 'SUBSCRIBED') this.events.emit('connection', { state: 'connected' });
        // Errors here are usually the network; supabase-js keeps retrying. A real loss of access
        // shows up as failed queries instead, so this never signs the admin out.
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') this.events.emit('connection', { state: 'reconnecting' });
      });
  }

  signOut() {
    this.disconnect();
    // Drops this browser's tokens; the mobile app and other devices stay signed in.
    this.addCleanup((supabase) => supabase.auth.signOut({ scope: 'local' }));
  }

  /** Closes the connection but keeps this browser's tokens, so `resume` works afterwards. */
  disconnect() {
    this.generation++;
    const { channel } = this;
    if (channel) this.addCleanup((supabase) => supabase.removeChannel(channel));
    this.channel = null;
    this.userId = '';
    this.messageIds.clear();
  }

  async recentVisitors(): Promise<VisitorInfo[]> {
    const gen = this.generation;
    const result = await this.signedIn
      .from('chat_conversations')
      .select(CONVERSATION_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(RECENT_VISITORS);
    const rows = this.rowsOf<ConversationRow>(result, gen);
    // Row level security hides everything from someone who is no longer an admin, without an error.
    if (!rows.length) await this.checkStillAdmin(gen);
    return rows.map(toVisitor);
  }

  async history(channels: string[], perChannel: number, since?: number): Promise<WireMessage[]> {
    const ids = channels.filter(isConversationId);
    if (!ids.length) return [];
    const rows = since === undefined ? await this.latestMessages(ids, perChannel) : await this.messagesSince(ids, since);
    return rows.map((row) => this.toWire(row)).sort((a, b) => a.seq - b.seq);
  }

  /** The last messages of each conversation, many conversations per query. */
  private async latestMessages(ids: string[], perChannel: number): Promise<MessageRow[]> {
    const gen = this.generation;
    const out: MessageRow[] = [];
    for (let i = 0; i < ids.length; i += HISTORY_BATCH) {
      const batch = ids.slice(i, i + HISTORY_BATCH);
      // The limit applies to each conversation's messages, not to all of them together.
      const result = await this.signedIn
        .from('chat_conversations')
        .select(`id, chat_messages!conversation_id(${MESSAGE_COLUMNS})`)
        .in('id', batch)
        .order('created_at', { referencedTable: 'chat_messages', ascending: false })
        .limit(perChannel, { referencedTable: 'chat_messages' });
      // Nesting needs a foreign key between the tables.
      if (result.error && NO_RELATIONSHIP.includes(result.error.code)) return this.latestMessagesOneByOne(ids, perChannel);
      for (const row of this.rowsOf<{ chat_messages: MessageRow[] }>(result, gen)) out.push(...row.chat_messages);
    }
    return out;
  }

  /** One query per conversation, a few at a time. */
  private async latestMessagesOneByOne(ids: string[], perChannel: number): Promise<MessageRow[]> {
    const gen = this.generation;
    const out: MessageRow[] = [];
    for (let i = 0; i < ids.length; i += HISTORY_CONCURRENCY) {
      const results = await Promise.all(
        ids.slice(i, i + HISTORY_CONCURRENCY).map((id) =>
          this.signedIn
            .from('chat_messages')
            .select(MESSAGE_COLUMNS)
            .eq('conversation_id', id)
            .order('created_at', { ascending: false })
            .limit(perChannel),
        ),
      );
      for (const result of results) out.push(...this.rowsOf<MessageRow>(result, gen));
    }
    return out;
  }

  /** Everything new since then, whatever the conversation: usually a single short page. */
  private async messagesSince(ids: string[], since: number): Promise<MessageRow[]> {
    const gen = this.generation;
    const wanted = new Set(ids);
    const from = new Date(since - CATCH_UP_OVERLAP_MS).toISOString();
    const out: MessageRow[] = [];
    let offset = 0;
    while (true) {
      const result = await this.signedIn
        .from('chat_messages')
        .select(MESSAGE_COLUMNS)
        .gte('created_at', from)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + CATCH_UP_PAGE - 1);
      const rows = this.rowsOf<MessageRow>(result, gen);
      // Until an empty page, since the project may allow fewer rows than asked for.
      if (!rows.length) return out;
      out.push(...rows.filter((row) => wanted.has(row.conversation_id)));
      offset += rows.length;
    }
  }

  /** A query's rows. Throws if it failed, and reports it when the session is no longer accepted. */
  private rowsOf<T>({ data, error, status }: { data: unknown; error: { message: string } | null; status: number }, gen: number): T[] {
    if (!error) return (data ?? []) as T[];
    if (status === 401) this.emitDenied(gen);
    throw new Error(`Supabase query failed: ${error.message}`, { cause: error });
  }

  private async checkStillAdmin(gen: number) {
    const { data, error } = await this.signedIn.rpc('chat_is_admin');
    if (!error && !data) this.emitDenied(gen);
  }

  private emitDenied(gen: number) {
    if (gen === this.generation) this.events.emit('connection', { state: 'denied' });
  }

  watch() {
    // Every conversation's messages already arrive on chat:admin.
  }

  async send(channel: string, { id, text, author }: { id: string; text: string; author: string }) {
    if (!isConversationId(channel)) throw new Error("This conversation isn't from the Supabase chat.");
    const { data, error } = await this.signedIn
      .from('chat_messages')
      // Reusing the inbox's id makes the broadcast echo match this message.
      .insert({ ...(isConversationId(id) && { id }), conversation_id: channel, text, sender_name: author })
      .select(MESSAGE_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error('Send failed.');
    return this.toWire(data as MessageRow);
  }

  setTyping() {
    // Not available on Supabase in this setup.
  }

  markSeen(channel: string, seq: number) {
    const messageId = this.messageIds.get(`${channel}:${seq}`);
    if (!messageId || !this.supabase) return;
    this.supabase
      .rpc('chat_mark_read', { message_id: messageId })
      .then(({ error }) => error && console.warn('Could not mark the chat as read', error));
  }

  private toWire(row: MessageRow): WireMessage {
    const seq = parseTimestamp(row.created_at);
    if (!row.from_admin) this.messageIds.set(`${row.conversation_id}:${seq}`, row.id);
    return {
      id: row.id,
      channel: row.conversation_id,
      authorId: row.from_admin ? this.userId : row.sender_id,
      author: row.sender_name || (row.from_admin ? 'Agent' : 'Visitor'),
      text: row.text,
      ts: seq,
      seq,
      status: row.from_admin ? 'sent' : undefined,
    };
  }

  /** Signing in works for any user of the project; only those in chat_admins may use the inbox. */
  private async requireAdmin(supabase: SupabaseClient) {
    const { data, error } = await supabase.rpc('chat_is_admin');
    if (error || !data) {
      await supabase.auth.signOut({ scope: 'local' });
      throw new Error(
        error ? "Couldn't check admin access. Was the chat SQL run on this project?" : "This user isn't a chat admin. Add it to chat_admins first.",
      );
    }
  }

  private async client() {
    return (this.supabase ??= await this.getClient());
  }

  private addCleanup(task: (supabase: SupabaseClient) => Promise<unknown>) {
    const { supabase, cleanup } = this;
    if (supabase) this.cleanup = Promise.all([cleanup, task(supabase)]).catch((err) => console.warn('Could not disconnect cleanly', err));
  }

  private assertCurrent(gen: number) {
    if (gen !== this.generation) throw new Error('The connection was closed.');
  }

  private get signedIn() {
    if (!this.supabase || !this.userId) throw new Error('Not signed in.');
    return this.supabase;
  }
}
