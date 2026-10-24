export type MessageStatus = 'sending' | 'sent' | 'seen' | 'failed';

export type PresenceStatus = 'online' | 'away' | 'offline';

export interface ChatMessageData {
  id: string;
  authorId: string;
  author: string;
  text: string;
  /** Epoch milliseconds. */
  ts: number;
  status?: MessageStatus;
  /** Small label next to the author, e.g. "Bot" or "Example". */
  tag?: string;
}

export interface RegisterValues {
  name: string;
  email: string;
  phone: string;
}

export interface ChatUser extends RegisterValues {
  id: string;
}
