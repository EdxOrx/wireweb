import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { ChatToast } from './chat-toast.js';
import './chat-toast.js';

type Args = { text: string; duration: number };

const meta = {
  title: 'Chat/Toast',
  component: 'chat-toast',
  tags: ['autodocs'],
  parameters: { docs: { story: { inline: false, iframeHeight: 160 } } },
  args: { text: 'New message from María González', duration: 2600 },
  render: ({ text, duration }) => html`
    <button
      type="button"
      @click=${(e: Event) => ((e.target as HTMLElement).nextElementSibling as ChatToast).show(text)}
    >
      Show toast
    </button>
    <chat-toast .duration=${duration}></chat-toast>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Appears at the bottom of the viewport and hides itself. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(canvasElement.querySelector('button')!);
    const toast = canvasElement.querySelector('chat-toast')!;
    await waitFor(() => expect(toast.shadowRoot!.textContent).toContain(args.text));
  },
};

export const Short: Story = { args: { text: 'Signed out', duration: 1200 } };
