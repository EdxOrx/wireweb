import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent } from 'storybook/test';
import { ADMIN_ID, sampleConversations } from '../fixtures.js';
import type { InboxConversation } from '../types.js';
import './admin-conversation-view.js';

type Args = {
  conversation: InboxConversation | null;
  onSend: (e: CustomEvent<{ text: string }>) => void;
  onTyping: (e: CustomEvent<{ typing: boolean }>) => void;
};

const meta = {
  title: 'Admin/ConversationView',
  component: 'admin-conversation-view',
  tags: ['autodocs'],
  parameters: { bare: true },
  args: { conversation: sampleConversations[2], onSend: fn(), onTyping: fn() },
  render: (args) => html`
    <admin-conversation-view
      style="height: 640px"
      .conversation=${args.conversation}
      me-id=${ADMIN_ID}
      @chat-send=${args.onSend}
      @chat-typing=${args.onTyping}
    ></admin-conversation-view>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Replies bubble `chat-send`; typing bubbles `chat-typing` for the visitor's indicator. */
export const Conversation: Story = {
  play: async ({ canvasElement, args }) => {
    const view = canvasElement.querySelector('admin-conversation-view')!;
    const textarea = view.shadowRoot!.querySelector('chat-composer')!.shadowRoot!.querySelector('textarea')!;
    await userEvent.type(textarea, 'Happy to help!');
    await expect(args.onTyping).toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    await expect(args.onSend).toHaveBeenCalledOnce();
  },
};

export const VisitorTyping: Story = { args: { conversation: sampleConversations[1] } };

/** Messages from earlier days get a divider. */
export const OlderMessages: Story = { args: { conversation: sampleConversations[3] } };

export const NothingSelected: Story = { args: { conversation: null } };
