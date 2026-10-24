import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './chat-badge.js';

type Args = { count: number; max: number };

const meta = {
  title: 'Chat/Badge',
  component: 'chat-badge',
  tags: ['autodocs'],
  argTypes: {
    count: { control: { type: 'number', min: 0 } },
    max: { control: { type: 'number', min: 1 } },
  },
  args: { count: 3, max: 9 },
  render: ({ count, max }) => html`<chat-badge .count=${count} .max=${max}></chat-badge>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const OverMax: Story = { args: { count: 24 } };

/** Renders nothing when there is nothing unread. */
export const Empty: Story = { args: { count: 0 } };
