import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './chat-avatar';

type Args = { name: string; accent: boolean; size: 'md' | 'lg' };

const meta = {
  title: 'Chat/Avatar',
  component: 'chat-avatar',
  tags: ['autodocs'],
  argTypes: {
    size: { control: 'inline-radio', options: ['md', 'lg'] },
  },
  args: { name: 'Ana Torres', accent: false, size: 'md' },
  render: ({ name, accent, size }) =>
    html`<chat-avatar name=${name} ?accent=${accent} size=${size}></chat-avatar>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Accent: Story = { args: { accent: true, name: 'Carlos Mendoza' } };

export const Large: Story = { args: { size: 'lg' } };

export const SingleName: Story = { args: { name: 'Hilo' } };
