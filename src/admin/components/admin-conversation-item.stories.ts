import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './admin-conversation-item.js';

type Args = {
  name: string;
  preview: string;
  time: number;
  color: string;
  unread: boolean;
  active: boolean;
  typing: boolean;
};

const meta = {
  title: 'Admin/ConversationItem',
  component: 'admin-conversation-item',
  tags: ['autodocs'],
  argTypes: { color: { control: 'color' }, time: { control: 'date' } },
  args: {
    name: 'María González',
    preview: 'Also, is there a discount if we pay yearly?',
    time: Date.now() - 12 * 60_000,
    color: '#7a4fb5',
    unread: false,
    active: false,
    typing: false,
  },
  render: (args) => html`
    <div style="max-width: 328px; background: light-dark(#fff, #1b1a21); padding: 6px; border-radius: 12px">
      <admin-conversation-item
        name=${args.name}
        .preview=${args.preview}
        .time=${args.time}
        color=${args.color}
        ?unread=${args.unread}
        ?active=${args.active}
        ?typing=${args.typing}
      ></admin-conversation-item>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Read: Story = {};

export const Unread: Story = { args: { unread: true } };

export const Active: Story = { args: { active: true } };

export const Typing: Story = { args: { typing: true, unread: true } };

export const Yesterday: Story = {
  args: { name: 'Tom Becker', color: '#3c7d3a', preview: 'You: Yes, from Reports → Export.', time: Date.now() - 26 * 3_600_000 },
};
