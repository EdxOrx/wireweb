import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { MessageStatus } from './shared/types';
import './chat-message';

type Args = {
  author: string;
  text: string;
  timestamp: number;
  mine: boolean;
  status: MessageStatus | '';
  tag: string;
};

const meta = {
  title: 'Chat/Message',
  component: 'chat-message',
  tags: ['autodocs'],
  argTypes: {
    status: { control: 'inline-radio', options: ['', 'sending', 'sent', 'failed'] },
    timestamp: { control: 'date' },
  },
  args: {
    author: 'Ana Torres',
    text: 'Hi Carlos! Thanks for reaching out. How can we help today?',
    timestamp: new Date('2026-10-12T10:24:00').getTime(),
    mine: false,
    status: '',
    tag: '',
  },
  render: (args) => html`
    <div style="max-width: 370px">
      <chat-message
        author=${args.author}
        .text=${args.text}
        .timestamp=${args.timestamp}
        status=${args.status}
        tag=${args.tag}
        ?mine=${args.mine}
      ></chat-message>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Incoming: Story = {};

export const Mine: Story = {
  args: { mine: true, author: 'Carlos Mendoza', text: 'I was charged twice for my last order.', status: 'sent' },
};

export const Sending: Story = { args: { ...Mine.args, status: 'sending' } };

export const Failed: Story = { args: { ...Mine.args, status: 'failed' } };

export const WithTag: Story = { args: { author: 'Hilo Bot', tag: 'Bot' } };

export const LongText: Story = {
  args: {
    text: 'Line breaks are kept.\n\nAnd very long words wrap instead of overflowing: https://example.com/orders/HL-48213/refunds/requests/9f1c2a',
  },
};
