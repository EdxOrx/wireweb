import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { demoMessages, demoUser } from './shared/fixtures.js';
import type { ChatMessageData } from './shared/types.js';
import type { ChatThread } from './chat-thread.js';
import './chat-thread.js';

type Args = { messages: ChatMessageData[]; currentUserId: string; notice: string; emptyText: string };

const meta = {
  title: 'Chat/Thread',
  component: 'chat-thread',
  tags: ['autodocs'],
  args: {
    messages: demoMessages,
    currentUserId: demoUser.id,
    notice: 'Chat started today',
    emptyText: 'No messages yet. Say hi!',
  },
  render: (args) => renderThread(args),
} satisfies Meta<Args>;

function renderThread(args: Args) {
  return html`
    <div style="max-width: 370px; height: 420px; display: grid; border: 1px solid light-dark(#dad7e3, #34313d); border-radius: 12px; overflow: hidden">
      <chat-thread
        .messages=${args.messages}
        current-user-id=${args.currentUserId}
        notice=${args.notice}
        empty-text=${args.emptyText}
      ></chat-thread>
    </div>
  `;
}

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Empty: Story = { args: { messages: [], notice: '' } };

/** Messages added after the first render slide in, and the thread follows them. */
export const LiveMessages: Story = {
  render: (args) => {
    let n = 0;
    const add = (e: Event) => {
      const thread = (e.target as HTMLElement).parentElement!.querySelector<ChatThread>('chat-thread')!;
      const mine = n++ % 2 === 0;
      thread.messages = [
        ...thread.messages,
        {
          id: `live-${Date.now()}`,
          authorId: mine ? demoUser.id : 'agent-1',
          author: mine ? demoUser.name : 'Ana Torres',
          text: mine ? 'Another question…' : 'Happy to help!',
          ts: Date.now(),
          status: mine ? 'sent' : undefined,
        },
      ];
    };
    return html`
      <button type="button" @click=${add} style="margin-bottom: 12px">Add message</button>
      ${renderThread(args)}
    `;
  },
};

/** `day-dividers` adds "Today", "Yesterday"… between days. */
export const DayDividers: Story = {
  render: (args) => html`
    <div style="max-width: 370px; height: 420px; display: grid">
      <chat-thread
        day-dividers
        current-user-id=${args.currentUserId}
        .messages=${[
          { id: 'd1', authorId: 'agent-1', author: 'Ana Torres', text: 'Your refund was approved.', ts: Date.now() - 26 * 3_600_000 },
          { id: 'd2', authorId: args.currentUserId, author: 'John Doe', text: 'Thanks!', ts: Date.now() - 25.9 * 3_600_000, status: 'seen' as const },
          ...args.messages,
        ]}
      ></chat-thread>
    </div>
  `,
};
