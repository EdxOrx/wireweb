import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent } from 'storybook/test';
import './chat-launcher.js';

type Args = { open: boolean; unread: number; onToggle: (e: CustomEvent<{ open: boolean }>) => void };

const meta = {
  title: 'Chat/Launcher',
  component: 'chat-launcher',
  tags: ['autodocs'],
  argTypes: { unread: { control: { type: 'number', min: 0 } } },
  args: { open: false, unread: 0, onToggle: fn() },
  render: ({ open, unread, onToggle }) =>
    html`<chat-launcher ?open=${open} .unread=${unread} @chat-toggle=${onToggle}></chat-launcher>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Click to toggle: the chat icon turns into a close icon. */
export const Closed: Story = {
  play: async ({ canvasElement, args }) => {
    const button = canvasElement.querySelector('chat-launcher')!.shadowRoot!.querySelector('button')!;
    await userEvent.click(button);
    await expect(args.onToggle).toHaveBeenCalledOnce();
    await expect(button.getAttribute('aria-expanded')).toBe('true');
  },
};

export const Open: Story = { args: { open: true } };

export const Unread: Story = { args: { unread: 3 } };

export const ManyUnread: Story = { args: { unread: 27 } };
