import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { fn } from 'storybook/test';
import './admin-conversation-header.js';

type Args = {
  name: string;
  email: string;
  phone: string;
  color: string;
  online: boolean | undefined;
  onBack: () => void;
  onMarkUnread: () => void;
};

const meta = {
  title: 'Admin/ConversationHeader',
  component: 'admin-conversation-header',
  tags: ['autodocs'],
  parameters: { bare: true },
  argTypes: {
    color: { control: 'color' },
    online: { control: 'inline-radio', options: [true, false, undefined] },
  },
  args: {
    name: 'María González',
    email: 'maria.g@gmail.com',
    phone: '+1 (555) 201-4410',
    color: '#7a4fb5',
    online: true,
    onBack: fn(),
    onMarkUnread: fn(),
  },
  render: (args) => html`
    <admin-conversation-header
      name=${args.name}
      email=${args.email}
      phone=${args.phone}
      color=${args.color}
      .online=${args.online}
      @admin-back=${args.onBack}
      @admin-mark-unread=${args.onMarkUnread}
    ></admin-conversation-header>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Online: Story = {};

export const Offline: Story = { args: { online: false } };

/** Without presence enabled on the keyset the pill is hidden. */
export const NoPresence: Story = { args: { online: undefined } };

/** Narrow screens show a back button and hide the "Mark unread" text. */
export const Mobile: Story = { globals: { viewport: { value: 'mobile1', isRotated: false } } };
