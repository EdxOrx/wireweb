import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './chat-avatar.js';

type Args = { name: string; accent: boolean; size: 'md' | 'lg'; color: string };

const meta = {
  title: 'Chat/Avatar',
  component: 'chat-avatar',
  tags: ['autodocs'],
  argTypes: {
    size: { control: 'inline-radio', options: ['md', 'lg'] },
    color: { control: 'color' },
  },
  args: { name: 'Ana Torres', accent: false, size: 'md', color: '' },
  render: ({ name, accent, size, color }) =>
    html`<chat-avatar name=${name} ?accent=${accent} size=${size} color=${color}></chat-avatar>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Accent: Story = { args: { accent: true, name: 'John Doe' } };

export const Large: Story = { args: { size: 'lg' } };

export const SingleName: Story = { args: { name: 'Hilo' } };

/** Per-person colors, as in the admin inbox. Light colors get dark initials automatically. */
export const Colored: Story = {
  render: () => html`
    <div style="display: flex; gap: 8px">
      ${['#7a4fb5', '#b8542a', '#2f6db5', '#3c7d3a', '#facc15'].map(
        (color, i) =>
          html`<chat-avatar size="lg" color=${color} name=${['María González', 'James Whitaker', 'Lucía Herrera', 'Tom Becker', 'Sol Ruiz'][i]}></chat-avatar>`,
      )}
    </div>
  `,
};
