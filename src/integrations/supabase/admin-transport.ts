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
 *   sign-in             the admin's Supabase user (listed in chat_admins); the
 *                       "admin key" field is the password, the email is `adminEmail`
 *   chat_conversations  one row per chat; its id is the inbox's "channel"
 *   chat_messages       one row per message
 *   chat:admin          private Realtime channel where the database broadcasts
 *                       every new conversation and message
 *   chat_mark_read      opening a chat marks it read, shared with the mobile app's unread counts
 *
 * Typing, "seen" receipts and online status aren't part of the Supabase setup,
 * so the inbox doesn't show them.
 *
 *   app.transport = new SupabaseAdminTransport({ url, key, adminEmail, captcha });
 */

export interface SupabaseAdminOptions extends SupabaseConnectionOptions {
  /** The admin's email; the password is typed in the sign-in form. */
  adminEmail: string;
}

const ADMIN_TOPIC = 'chat:admin';
const RECENT_VISITORS = 100;
const HISTORY_CONCURRENCY = 8;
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

  /** The signed-in admin. Every admin's reply counts as "mine", so other admins' replies never show as unread. */
  get adminId() {
    return this.userId;
  }

  on<K extends keyof TransportEvents>(type: K, listener: TransportEvents[K]) {
    return this.events.on(type, listener);
  }

  async signIn({ key }: AdminCredentials): Promise<SupabaseAdminSession> {
    const { adminEmail: email, captcha } = this.options;
    if (!email) throw new Error("The admin's email isn't configured.");
    const gen = ++this.generation;
    const supabase = await this.client();
    await this.cleanup;

    const captchaToken = captcha ? await captcha.getToken() : undefined;
    this.assertCurrent(gen);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: key, options: { captchaToken } });
    if (error || !data.user) {
      if (error?.code === 'invalid_credentials') throw new Error("That password isn't valid.");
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
    const { data, error } = await this.signedIn
      .from('chat_conversations')
      .select(CONVERSATION_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(RECENT_VISITORS);
    if (error) {
      console.warn('Could not load conversations', error);
      return [];
    }
    return (data as ConversationRow[]).map(toVisitor);
  }

  async history(channels: string[], perChannel: number): Promise<WireMessage[]> {
    const ids = channels.filter(isConversationId);
    const out: WireMessage[] = [];

    // One query per conversation, so each gets its latest messages; a few at a time.
    for (let i = 0; i < ids.length; i += HISTORY_CONCURRENCY) {
      const batch = ids.slice(i, i + HISTORY_CONCURRENCY);
      const results = await Promise.all(
        batch.map((id) =>
          this.signedIn
            .from('chat_messages')
            .select(MESSAGE_COLUMNS)
            .eq('conversation_id', id)
            .order('created_at', { ascending: false })
            .limit(perChannel),
        ),
      );
      for (const { data, error } of results) {
        if (error) console.warn('Could not load history', error);
        else out.push(...(data as MessageRow[]).map((row) => this.toWire(row)));
      }
    }
    return out.sort((a, b) => a.seq - b.seq);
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
