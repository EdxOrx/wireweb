import type { ChatMessageData, ChatUser } from './types';

/** Sample data for stories and the demo page. */
export const demoUser: ChatUser = {
  id: 'user-1',
  name: 'Carlos Mendoza',
  email: 'carlos@example.com',
  phone: '+52 55 1234 5678',
};

const minutesAgo = (m: number) => Date.now() - m * 60_000;

export const demoMessages: ChatMessageData[] = [
  {
    id: 'm1',
    authorId: 'agent-1',
    author: 'Ana Torres',
    text: 'Hi Carlos! Thanks for reaching out. How can we help today?',
    ts: minutesAgo(6),
  },
  {
    id: 'm2',
    authorId: demoUser.id,
    author: demoUser.name,
    text: 'Hi Ana, I was charged twice for my last order.',
    ts: minutesAgo(5),
    status: 'sent',
  },
  {
    id: 'm3',
    authorId: 'agent-1',
    author: 'Ana Torres',
    text: 'Sorry about that! Could you share the order number?\nIt starts with "HL-".',
    ts: minutesAgo(4),
  },
  {
    id: 'm4',
    authorId: demoUser.id,
    author: demoUser.name,
    text: 'Sure, it is HL-48213.',
    ts: minutesAgo(1),
    status: 'sent',
  },
];
