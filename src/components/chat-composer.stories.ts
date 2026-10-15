import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent } from 'storybook/test';
import './chat-composer';

type Args = {
  placeholder: string;
  disabled: boolean;
  onSend: (e: CustomEvent<{ text: string }>) => void;
};

const meta = {
  title: 'Chat/Composer',
  component: 'chat-composer',
  tags: ['autodocs'],
  args: { placeholder: 'Write a message…', disabled: false, onSend: fn() },
  render: ({ placeholder, disabled, onSend }) => html`
    <div style="max-width: 370px">
      <chat-composer placeholder=${placeholder} ?disabled=${disabled} @chat-send=${onSend}></chat-composer>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Enter sends, Shift+Enter adds a line. The send button is disabled while the text is empty. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const composer = canvasElement.querySelector('chat-composer')!;
    const textarea = composer.shadowRoot!.querySelector('textarea')!;
    const send = composer.shadowRoot!.querySelector('chat-button')!;
    await expect(send.disabled).toBe(true);

    await userEvent.type(textarea, 'Hello{Shift>}{Enter}{/Shift}there');
    await expect(send.disabled).toBe(false);
    await userEvent.keyboard('{Enter}');

    await expect(args.onSend).toHaveBeenCalledOnce();
    const event = (args.onSend as ReturnType<typeof fn>).mock.calls[0][0] as CustomEvent;
    await expect(event.detail.text).toBe('Hello\nthere');
    await expect(textarea.value).toBe('');
  },
};

export const Disabled: Story = { args: { disabled: true, placeholder: 'Chat is closed' } };
