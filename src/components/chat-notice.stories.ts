import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './chat-notice.js';

type Args = { text: string };

const meta = {
  title: 'Chat/Notice',
  component: 'chat-notice',
  tags: ['autodocs'],
  args: { text: 'Ana joined the chat' },
  render: ({ text }) => html`<chat-notice>${text}</chat-notice>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Long: Story = {
  args: { text: 'Messages are saved only in this browser until a chat server is connected.' },
};
