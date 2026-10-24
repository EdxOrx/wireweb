import type { InboxConversation, WireMessage } from './types.js';

/** Sample inbox data for stories. */
export const ADMIN_ID = 'admin';

const minutesAgo = (m: number) => Date.now() - m * 60_000;

const messages = (channel: string, author: string, items: [from: 'in' | 'out', text: string, ago: number][]) =>
  items.map(([from, text, ago]): WireMessage => {
    const ts = minutesAgo(ago);
    return {
      id: `${channel}-${ago}`,
      channel,
      authorId: from === 'out' ? ADMIN_ID : channel,
      author: from === 'out' ? 'John Doe' : author,
      text,
      ts,
      seq: ts,
      status: from === 'out' ? 'seen' : undefined,
    };
  });

const conversation = (
  id: string,
  name: string,
  email: string,
  color: string,
  items: [from: 'in' | 'out', text: string, ago: number][],
  extra: Partial<InboxConversation> = {},
): InboxConversation => {
  const msgs = messages(`chat.${id}`, name, items);
  return {
    id,
    name,
    email,
    phone: '+1 (555) 123-4567',
    channel: `chat.${id}`,
    color,
    messages: msgs,
    unread: false,
    typing: false,
    online: false,
    updatedAt: msgs.at(-1)?.ts ?? Date.now(),
    ...extra,
  };
};

export const sampleConversations: InboxConversation[] = [
  conversation(
    'maria',
    'María González',
    'maria.g@gmail.com',
    '#7a4fb5',
    [
      ['in', "Hola! I'm looking at the Pro plan. Does it include more than 3 team members?", 14],
      ['in', 'Also, is there a discount if we pay yearly?', 12],
    ],
    { unread: true, online: true },
  ),
  conversation(
    'james',
    'James Whitaker',
    'j.whitaker@outlook.com',
    '#b8542a',
    [['in', "My card keeps getting declined at checkout. I've tried two different cards.", 31]],
    { unread: true, online: true, typing: true },
  ),
  conversation('lucia', 'Lucía Herrera', 'lucia@herreradesign.mx', '#2f6db5', [
    ['in', 'Where can I find my API key?', 95],
    ['out', 'Hi Lucía! Go to Settings → Developers → API keys. You can create a new key there.', 90],
    ['in', 'Found it, thank you!', 88],
  ]),
  conversation('tom', 'Tom Becker', 'tom@beckerco.de', '#3c7d3a', [
    ['in', 'Can I export my chat history to CSV?', 60 * 26],
    ['out', 'Yes, from Reports → Export. Pick the date range and choose CSV.', 60 * 26 - 3],
  ]),
];
