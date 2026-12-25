import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { ChatMessageData, ChatUser, ChatWidget, RegisterValues } from '../../components/index.js';
import { advanceStatus, connectWithRetry, mergeHistory, readJson, UUID_RE, writeJson } from '../shared.js';
import { lazyClient, MESSAGE_COLUMNS, parseTimestamp, type MessageRow, type SupabaseConnectionOptions } from './shared.js';

/**
 * Connects a <chat-widget> to the Supabase chat (see the chat SQL migration):
 *  - registration signs the visitor in anonymously (with a captcha token when
 *    `captcha` is set) and creates their row in chat_conversations;
 *  - messages are rows in chat_messages, which the database broadcasts to the
 *    private channel chat:conversation:<id>;
 *  - while the page is open, the visitor shows as online to the phone app,
 *    through presence on the private channel chat:presence:<id>;
 *  - "Change your details" updates that row, which needs an UPDATE policy
 *    letting visitors change name, email and phone on their own conversation.
 *    Without it, the form tells them the details couldn't be saved.
 * supabase-js keeps the anonymous session in localStorage and the conversation
 * is kept next to it, so returning visitors keep their chat.
 *
 *   new SupabaseVisitorConnection({ url, key, captcha }).attach(widget);
 */

export interface SupabaseVisitorOptions extends SupabaseConnectionOptions {
  /** localStorage key for the visitor's conversation. Default "supabase-chat-session". */
  storageKey?: string;
  /** Messages loaded when the chat opens. Default 50. */
  historyCount?: number;
}

interface ChatSession {
  conversationId: string;
  /** The anonymous Supabase user that owns the conversation. */
  userId: string;
  name: string;
  email: string;
  phone: string;
}

const toUser = (s: ChatSession): ChatUser => ({ id: s.userId, name: s.name, email: s.email, phone: s.phone });

/** The visitor's columns in chat_conversations. */
const toDetails = ({ name, email, phone }: RegisterValues) => ({
  name: name.trim().slice(0, 120),
  email: email.trim().slice(0, 254),
  phone: phone.trim().slice(0, 40),
});

/** The signed-in user's id, or undefined without one. Throws when that can't be told, e.g. offline. */
const currentUserId = async (supabase: SupabaseClient) => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user.id;
};

export class SupabaseVisitorConnection {
  private client: SharedClient;
  private current?: AttachedChat;

  constructor(private options: SupabaseVisitorOptions) {
    this.client = new SharedClient(options);
  }

  /** Wires the widget up and restores a returning visitor's chat. Returns a function that undoes it. */
  attach(widget: ChatWidget): () => void {
    this.current?.detach();
    const chat = new AttachedChat(widget, this.options, this.client);
    this.current = chat;
    return () => chat.detach();
  }
}

/** The Supabase client, kept from one attached widget to the next. */
class SharedClient {
  readonly get: ReturnType<typeof lazyClient>;
  /** Settles once the channels being left are gone. */
  removal: Promise<unknown> = Promise.resolve();

  constructor(options: SupabaseVisitorOptions) {
    this.get = lazyClient(options);
  }

  leave(channel: RealtimeChannel) {
    const previous = this.removal;
    this.removal = this.get()
      .then((supabase) => Promise.all([previous, supabase.removeChannel(channel)]))
      .catch(() => {});
  }
}

/** One widget's chat, from `attach` until it's detached. */
class AttachedChat {
  private session: ChatSession | null = null;
  private channel: RealtimeChannel | null = null;
  private presence: RealtimeChannel | null = null;
  private attached = true;
  private readonly storageKey: string;

  constructor(
    private widget: ChatWidget,
    private options: SupabaseVisitorOptions,
    private client: SharedClient,
  ) {
    this.storageKey = options.storageKey ?? 'supabase-chat-session';
    widget.registerHandler = this.register;
    widget.addEventListener('chat-send', this.onSend);

    // Returning visitor: restore the chat if this browser still has the session that owns it.
    const existing = readJson<ChatSession>(this.storageKey);
    if (existing) {
      widget.messages = [];
      void this.start(existing).then(() => {
        // Not confirmed yet (e.g. offline): keep showing the chat while it retries.
        if (this.isCurrent(existing)) widget.user = toUser(existing);
      });
    }
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    this.disconnect();
    this.widget.removeEventListener('chat-send', this.onSend);
    this.widget.registerHandler = undefined;
  }

  // ---------------------------------------------------------------- connection

  private isCurrent(session: ChatSession) {
    return this.attached && this.session === session;
  }

  private start(next: ChatSession) {
    this.session = next;
    return connectWithRetry(
      () => this.connect(next),
      () => this.isCurrent(next) && !this.channel,
    );
  }

  private async connect(next: ChatSession) {
    this.disconnect();
    const isCurrent = () => this.isCurrent(next);
    const supabase = await this.client.get();
    const userId = await currentUserId(supabase);
    if (!isCurrent()) return;
    // Only a session that is confirmed gone (or someone else's) ends the chat.
    if (userId !== next.userId) return this.reset();
    this.widget.user = toUser(next);

    // A channel that is still leaving would be handed out again for the same topic.
    await this.client.removal;
    // Make sure Realtime uses the visitor's session, which the private channel requires.
    await supabase.realtime.setAuth();
    if (!isCurrent() || this.channel) return;

    let loaded = false;
    const loadHistory = async () => {
      const history = await this.fetchHistory(supabase, next);
      if (!isCurrent()) return;
      mergeHistory(this.widget, history, !loaded);
      loaded = true;
    };

    this.channel = supabase
      .channel(`chat:conversation:${next.conversationId}`, { config: { private: true } })
      .on('broadcast', { event: 'message' }, ({ payload }) => {
        if (isCurrent()) this.onMessage(this.toMessage(payload as MessageRow));
      })
      .subscribe((status) => {
        // Broadcasts aren't replayed: load what was sent before every (re)join.
        if (status === 'SUBSCRIBED' && isCurrent()) void connectWithRetry(loadHistory, isCurrent);
      });

    this.announcePresence(supabase, next);

    // Don't wait for the join, which can take a while. If this fails, the chat still works.
    await connectWithRetry(loadHistory, isCurrent);
  }

  /** On a channel of its own, so a project without the SQL rule for it still gets its messages. */
  private announcePresence(supabase: SupabaseClient, session: ChatSession) {
    const presence = supabase.channel(`chat:presence:${session.conversationId}`, {
      config: { private: true, presence: { enabled: true } },
    });
    this.presence = presence;
    presence.subscribe((status, err) => {
      if (this.presence !== presence) return;
      // Presence is lost with the connection: announce it after every (re)join.
      if (status === 'SUBSCRIBED') void presence.track({ online: true });
      else if (status === 'CHANNEL_ERROR' && /permission/i.test(err?.message ?? '')) {
        console.warn("The visitor won't show as online: the project is missing the presence rules (see supabase/README.md).");
        this.presence = null;
        this.client.leave(presence);
      }
    });
  }

  private disconnect() {
    const { channel, presence } = this;
    this.channel = null;
    this.presence = null;
    if (channel) this.client.leave(channel);
    if (presence) this.client.leave(presence);
  }

  private reset() {
    this.disconnect();
    writeJson(this.storageKey, null);
    this.session = null;
    this.widget.messages = [];
    this.widget.user = null;
  }

  private async fetchHistory(supabase: SupabaseClient, session: ChatSession) {
    const { data, error } = await supabase
      .from('chat_messages')
      .select(MESSAGE_COLUMNS)
      .eq('conversation_id', session.conversationId)
      .order('created_at', { ascending: false })
      .limit(this.options.historyCount ?? 50);
    if (error) throw error;
    return (data as MessageRow[]).reverse().map((row) => this.toMessage(row));
  }

  // ---------------------------------------------------------------- registration

  private register = async (values: RegisterValues): Promise<ChatUser> => {
    const supabase = await this.client.get();
    const userId = await currentUserId(supabase).catch((err) => {
      console.error('Could not read the session', err);
      throw new Error("Couldn't reach the chat server. Check your connection and try again.");
    });
    if (this.session && this.session.userId === userId) return this.updateDetails(supabase, this.session, values);

    const ownerId = userId ?? (await this.signInAnonymously(supabase));
    const { data: conversation, error } = await supabase.from('chat_conversations').insert(toDetails(values)).select('id').single();
    if (error || !conversation) {
      console.error('Could not create conversation', error);
      throw new Error('Could not start the chat.');
    }

    const next: ChatSession = { conversationId: conversation.id, userId: ownerId, ...values };
    writeJson(this.storageKey, next);
    this.widget.messages = [];
    // The chat exists from here on, so connection problems are retried instead of failing the form.
    await this.start(next);
    return toUser(next);
  };

  private async signInAnonymously(supabase: SupabaseClient) {
    const { captcha } = this.options;
    const captchaToken = captcha ? await captcha.getToken() : undefined;
    const { data, error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
    if (error || !data.session) {
      console.error('Anonymous sign-in failed', error);
      throw new Error('Could not start the chat.');
    }
    return data.session.user.id;
  }

  /** "Change your details": same conversation, new details. */
  private async updateDetails(supabase: SupabaseClient, current: ChatSession, values: RegisterValues) {
    const { data, error } = await supabase
      .from('chat_conversations')
      .update(toDetails(values))
      .eq('id', current.conversationId)
      .select('id');
    // Without an UPDATE policy this isn't an error: no row matches, so nothing is saved.
    if (error || !data?.length) {
      console.error('Could not update the details. Visitors need an UPDATE policy on their chat_conversations row.', error);
      throw new Error('Could not save your details. Please try again.');
    }
    Object.assign(current, values);
    if (this.session === current) writeJson(this.storageKey, current);
    if (!this.channel) void this.start(current);
    return toUser(current);
  }

  // ---------------------------------------------------------------- messages

  private toMessage(row: MessageRow): ChatMessageData {
    const mine = row.sender_id === this.session?.userId;
    return {
      id: row.id,
      authorId: row.sender_id,
      author: row.sender_name || (mine ? this.session!.name : 'Agent'),
      text: row.text,
      ts: parseTimestamp(row.created_at),
      status: mine ? 'sent' : undefined,
    };
  }

  private onMessage(message: ChatMessageData) {
    const { widget } = this;
    if (widget.messages.some((m) => m.id === message.id)) advanceStatus(widget, message.id, 'sent');
    else widget.addMessage(message);
  }

  private onSend = async (e: Event) => {
    const { widget, session } = this;
    const message = (e as CustomEvent<ChatMessageData>).detail;
    if (!session) return advanceStatus(widget, message.id, 'failed');

    // Reusing the widget's id makes the broadcast echo match this message.
    const reuseId = UUID_RE.test(message.id);
    try {
      const supabase = await this.client.get();
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({
          ...(reuseId && { id: message.id }),
          conversation_id: session.conversationId,
          text: message.text,
          sender_name: session.name,
        })
        .select('id')
        .single();
      if (error) throw error;

      if (reuseId) advanceStatus(widget, message.id, 'sent');
      // The echo may have arrived first, under the database's id.
      else if (widget.messages.some((m) => m.id === data.id)) widget.messages = widget.messages.filter((m) => m.id !== message.id);
      else widget.updateMessage(message.id, { id: data.id, status: 'sent' });
    } catch (err) {
      console.error('Send failed', err);
      advanceStatus(widget, message.id, 'failed');
    }
  };
}
