import type { ChatMessageData } from '../components/index.js';

/** What the agent types on the sign-in screen. */
export interface AdminCredentials {
  /** Display name shown to visitors on the agent's replies. Empty when signing in with an email. */
  name: string;
  /** Only when the transport's `signInWith` is 'email'. */
  email?: string;
  /** Admin key, or the password that goes with `email`. Never stored. */
  key: string;
}

/**
 * Whatever the transport needs to reconnect without the admin key
 * (e.g. an access token). Stored in sessionStorage so a reload keeps you
 * signed in, so it must be JSON-serializable.
 */
export type AdminSession = Record<string, unknown> & { expiresAt?: number };

/** A visitor who started a chat. */
export interface VisitorInfo {
  visitorId: string;
  channel: string;
  name: string;
  email: string;
  phone: string;
  startedAt: number;
}

/** A chat message as it travels over the wire. */
export interface WireMessage extends ChatMessageData {
  channel: string;
  /**
   * Increasing number assigned by your backend (a timestamp, a database id,
   * a provider's message cursor…). Orders messages and drives unread/"seen".
   */
  seq: number;
}

export type ConnectionState = 'connected' | 'reconnecting' | 'denied';

export interface TransportEvents {
  visitor: (visitor: VisitorInfo) => void;
  message: (message: WireMessage) => void;
  typing: (e: { channel: string; typing: boolean }) => void;
  /** The visitor has read everything up to `seq`. */
  seen: (e: { channel: string; seq: number }) => void;
  presence: (e: { channel: string; online: boolean }) => void;
  connection: (e: { state: ConnectionState }) => void;
}

/**
 * Everything the inbox needs from your backend. Implement it once on top of
 * whatever you use (your own WebSocket/REST API, Ably, Pusher, PubNub,
 * Firebase…); the UI and the inbox logic stay the same. See the
 * "Admin/Connecting a backend" page in Storybook, and MockAdminTransport
 * for a complete in-memory example.
 */
export interface AdminTransport {
  /** The agent's user id on the provider; messages with this author are "mine". */
  readonly adminId: string;
  /** What the sign-in form asks for: a name and an admin key (default), or an email and password. */
  readonly signInWith?: 'key' | 'email';
  /** Name shown to visitors on replies when the form doesn't ask for one. Defaults to "Agent". */
  readonly displayName?: string;
  /** Exchanges credentials for a session and connects. */
  signIn(credentials: AdminCredentials): Promise<AdminSession>;
  /** Reconnects with a stored session. */
  resume(session: AdminSession): Promise<void>;
  /** The agent signed out: disconnect and forget any credentials kept in the browser. */
  signOut(): void;
  /**
   * Disconnects without signing out, when the inbox leaves the page or its
   * transport is swapped; `resume` may follow. Without it, `signOut` is called.
   */
  disconnect?(): void;
  /**
   * Chats started recently, if the provider keeps history of them. If a channel
   * repeats, its last entry has the current details. Throw if they can't be
   * loaded: the inbox opens anyway and retries.
   */
  recentVisitors(): Promise<VisitorInfo[]>;
  /**
   * History for several channels, oldest first. Throw if it can't be loaded.
   * `since` is a hint when catching up: the inbox already has what came before
   * that `seq`, so older messages may be left out.
   */
  history(channels: string[], perChannel: number, since?: number): Promise<WireMessage[]>;
  /** Starts receiving live events for these conversation channels. */
  watch(channels: string[]): void;
  send(channel: string, message: { id: string; text: string; author: string }): Promise<WireMessage>;
  setTyping(channel: string, typing: boolean): void;
  markSeen(channel: string, seq: number): void;
  on<K extends keyof TransportEvents>(type: K, listener: TransportEvents[K]): () => void;
}

/** One conversation as the inbox UI shows it. */
export interface InboxConversation {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Channel replies go to (the visitor's latest session). */
  channel: string;
  color: string;
  messages: WireMessage[];
  unread: boolean;
  /** Undefined when presence isn't available. */
  online?: boolean;
  typing: boolean;
  /** Time of the last message, or when the chat started. Used for sorting. */
  updatedAt: number;
}
