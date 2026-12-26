/** Every text the chat shows or reads out to screen readers. */
export interface ChatStrings {
  /** Header title. */
  heading: string;
  subtitle: string;
  online: string;
  away: string;
  offline: string;

  // Registration form
  registerHeading: string;
  registerLede: string;
  registerSubmit: string;
  registerBusy: string;
  /** Shown when registration fails without a message of its own. */
  registerFailed: string;
  nameLabel: string;
  namePlaceholder: string;
  nameTooShort: string;
  emailLabel: string;
  emailPlaceholder: string;
  emailInvalid: string;
  phoneLabel: string;
  phonePlaceholder: string;
  phoneRequired: string;
  phoneCharacters: string;
  phoneLength: string;

  // Conversation
  placeholder: string;
  /** Status of your own messages. */
  sending: string;
  sent: string;
  seen: string;
  failed: string;
  /** `name` is empty when it isn't known who is typing. */
  typing: (name: string) => string;
  today: string;
  yesterday: string;

  // Screen readers only
  openChat: string;
  /** `shown` is the count as the badge shows it, e.g. "9+". Include it as is. */
  openChatUnread: (unread: number, shown: string) => string;
  closeChat: string;
  minimizeChat: string;
  editDetails: string;
  messages: string;
  message: string;
  send: string;
  /** Read before your own messages. */
  you: string;
  newMessage: (author: string, unread: number) => string;
}

export const DEFAULT_STRINGS: Readonly<ChatStrings> = {
  heading: 'Support',
  subtitle: 'We usually reply in a few minutes',
  online: 'Online',
  away: 'Away',
  offline: 'Offline',

  registerHeading: 'Hi! Tell us who you are',
  registerLede: "We'll use these details to reply to you.",
  registerSubmit: 'Start chatting',
  registerBusy: 'Starting…',
  registerFailed: 'Could not start the chat.',
  nameLabel: 'Name',
  namePlaceholder: 'John Doe',
  nameTooShort: 'Enter your name (at least 2 characters).',
  emailLabel: 'Email',
  emailPlaceholder: 'john@example.com',
  emailInvalid: 'Enter a valid email, like name@example.com.',
  phoneLabel: 'Phone number',
  phonePlaceholder: '+1 (555) 123-4567',
  phoneRequired: 'Enter your phone number.',
  phoneCharacters: 'Use digits, spaces, and an optional leading +.',
  phoneLength: 'Phone numbers have 7 to 15 digits.',

  placeholder: 'Write a message…',
  sending: 'sending',
  sent: 'sent',
  seen: 'seen',
  failed: 'not sent',
  typing: (name) => (name ? `${name} is typing` : 'Typing'),
  today: 'Today',
  yesterday: 'Yesterday',

  openChat: 'Open chat',
  openChatUnread: (unread, shown) => `Open chat, ${shown} unread ${unread === 1 ? 'message' : 'messages'}`,
  closeChat: 'Close chat',
  minimizeChat: 'Minimize chat',
  editDetails: 'Change your details',
  messages: 'Messages',
  message: 'Message',
  send: 'Send',
  you: 'You:',
  newMessage: (author, unread) => `New message from ${author}. ${unread} unread.`,
};

/** Fills the texts that are missing (or undefined) with the English defaults. */
export const resolveStrings = (overrides?: Partial<ChatStrings> | null): ChatStrings => ({
  ...DEFAULT_STRINGS,
  ...Object.fromEntries(Object.entries(overrides ?? {}).filter(([, value]) => value != null)),
});
