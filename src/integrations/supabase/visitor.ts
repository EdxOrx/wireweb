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
 *  - "Change your details" updates that row, which needs an UPDATE policy
 *    letting visitors change name, email and phone on their own conversation.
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

/** Postgres' insufficient_privilege. */
const PERMISSION_DENIED = '42501';

export class SupabaseVisitorConnection {
  private getClient: ReturnType<typeof lazyClient>;
  private detachCurrent?: () => void;
  /** Settles once the channels being left are gone. */
  private removal: Promise<unknown> = Promise.resolve();

  constructor(private options: SupabaseVisitorOptions) {
    this.getClient = lazyClient(options);
  }

  /** Wires the widget up and restores a returning visitor's chat. Returns a function that undoes it. */
  attach(widget: ChatWidget): () => void {
    this.detachCurrent?.();
    const { captcha, storageKey = 'supabase-chat-session', historyCount = 50 } = this.options;
    const getClient = this.getClient;
    let session: ChatSession | null = null;
    let channel: RealtimeChannel | null = null;
    let attached = true;

    const toMessage = (row: MessageRow): ChatMessageData => {
      const mine = row.sender_id === session?.userId;
      return {
        id: row.id,
        authorId: row.sender_id,
        author: row.sender_name || (mine ? session!.name : 'Agent'),
        text: row.text,
        ts: parseTimestamp(row.created_at),
        status: mine ? 'sent' : undefined,
      };
    };

    const disconnect = () => {
      const current = channel;
      channel = null;
      if (!current) return;
      const previous = this.removal;
      this.removal = this.getClient()
        .then((supabase) => Promise.all([previous, supabase.removeChannel(current)]))
        .catch(() => {});
    };

    const reset = () => {
      disconnect();
      writeJson(storageKey, null);
      session = null;
      widget.messages = [];
      widget.user = null;
    };

    /** The signed-in user's id, or undefined without one. Throws when that can't be told, e.g. offline. */
    const currentUserId = async (supabase: SupabaseClient) => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session?.user.id;
    };

    const connect = async (next: ChatSession) => {
      disconnect();
      const isCurrent = () => attached && session === next;
      const supabase = await getClient();
      const userId = await currentUserId(supabase);
      if (!isCurrent()) return;
      // Only a session that is confirmed gone (or someone else's) ends the chat.
      if (userId !== next.userId) return reset();
      widget.user = toUser(next);

      // A channel that is still leaving would be handed out again for the same topic.
      await this.removal;
      // Make sure Realtime uses the visitor's session, which the private channel requires.
      await supabase.realtime.setAuth();
      if (!isCurrent() || channel) return;

      let loaded = false;
      const loadHistory = async () => {
        const { data, error } = await supabase
          .from('chat_messages')
          .select(MESSAGE_COLUMNS)
          .eq('conversation_id', next.conversationId)
          .order('created_at', { ascending: false })
          .limit(historyCount);
        if (!isCurrent()) return;
        if (error) throw error;
        mergeHistory(widget, (data as MessageRow[]).reverse().map(toMessage), !loaded);
        loaded = true;
      };

      channel = supabase
        .channel(`chat:conversation:${next.conversationId}`, { config: { private: true } })
        .on('broadcast', { event: 'message' }, ({ payload }) => {
          if (!isCurrent()) return;
          const message = toMessage(payload as MessageRow);
          if (widget.messages.some((m) => m.id === message.id)) advanceStatus(widget, message.id, 'sent');
          else widget.addMessage(message);
        })
        .subscribe((status) => {
          // Broadcasts aren't replayed: load what was sent before every (re)join.
          if (status === 'SUBSCRIBED' && isCurrent()) void connectWithRetry(loadHistory, isCurrent);
        });

      // Don't wait for the join, which can take a while. If this fails, the chat still works.
      await connectWithRetry(loadHistory, isCurrent);
    };

    const start = (next: ChatSession) => {
      session = next;
      return connectWithRetry(
        () => connect(next),
        () => attached && session === next && !channel,
      );
    };

    /** "Change your details": same conversation, new details. */
    const updateDetails = async (supabase: SupabaseClient, current: ChatSession, values: RegisterValues) => {
      const { data, error } = await supabase
        .from('chat_conversations')
        .update(toDetails(values))
        .eq('id', current.conversationId)
        .select('id');
      if (error && error.code !== PERMISSION_DENIED) {
        console.error('Could not update the details', error);
        throw new Error('Could not save your details. Please try again.');
      }
      if (!data?.length) {
        console.error('The new details were not saved in Supabase: visitors need an UPDATE policy on their chat_conversations row.', error);
      }
      Object.assign(current, values);
      if (session === current) writeJson(storageKey, current);
      if (!channel) void start(current);
      return toUser(current);
    };

    widget.registerHandler = async (values: RegisterValues) => {
      const supabase = await getClient();
      let userId = await currentUserId(supabase).catch((err) => {
        console.error('Could not read the session', err);
        throw new Error("Couldn't reach the chat server. Check your connection and try again.");
      });
      if (session && session.userId === userId) return updateDetails(supabase, session, values);

      if (!userId) {
        const captchaToken = captcha ? await captcha.getToken() : undefined;
        const { data, error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
        if (error || !data.session) {
          console.error('Anonymous sign-in failed', error);
          throw new Error('Could not start the chat.');
        }
        userId = data.session.user.id;
      }

      const { data: conversation, error } = await supabase
        .from('chat_conversations')
        .insert(toDetails(values))
        .select('id')
        .single();
      if (error || !conversation) {
        console.error('Could not create conversation', error);
        throw new Error('Could not start the chat.');
      }

      const next: ChatSession = { conversationId: conversation.id, userId, ...values };
      writeJson(storageKey, next);
      widget.messages = [];
      // The chat exists from here on, so connection problems are retried instead of failing the form.
      await start(next);
      return toUser(next);
    };

    const onSend = async (e: Event) => {
      const message = (e as CustomEvent<ChatMessageData>).detail;
      if (!session) return advanceStatus(widget, message.id, 'failed');
      const { conversationId, name } = session;

      // Reusing the widget's id makes the broadcast echo match this message.
      const reuseId = UUID_RE.test(message.id);
      try {
        const supabase = await getClient();
        const { data, error } = await supabase
          .from('chat_messages')
          .insert({
            ...(reuseId && { id: message.id }),
            conversation_id: conversationId,
            text: message.text,
            sender_name: name,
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
    widget.addEventListener('chat-send', onSend);

    // Returning visitor: restore the chat if this browser still has the session that owns it.
    const existing = readJson<ChatSession>(storageKey);
    if (existing) {
      widget.messages = [];
      void start(existing).then(() => {
        // Not confirmed yet (e.g. offline): keep showing the chat while it retries.
        if (attached && session === existing) widget.user = toUser(existing);
      });
    }

    const detach = () => {
      if (!attached) return;
      attached = false;
      disconnect();
      widget.removeEventListener('chat-send', onSend);
      widget.registerHandler = undefined;
      if (this.detachCurrent === detach) this.detachCurrent = undefined;
    };
    return (this.detachCurrent = detach);
  }
}
