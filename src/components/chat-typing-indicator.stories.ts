import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './chat-typing-indicator.js';

type Args = { name: string };

const meta = {
  title: 'Chat/TypingIndicator',
  component: 'chat-typing-indicator',
  tags: ['autodocs'],
  args: { name: 'María' },
  render: ({ name }) => html`<chat-typing-indicator name=${name}></chat-typing-indicator>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const WithoutName: Story = { args: { name: '' } };
