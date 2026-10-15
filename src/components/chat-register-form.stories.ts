import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { demoUser } from './shared/fixtures';
import type { RegisterValues } from './shared/types';
import type { ChatTextField } from './chat-text-field';
import './chat-register-form';

type Args = {
  heading: string;
  lede: string;
  submitLabel: string;
  hint: string;
  values: Partial<RegisterValues>;
  onRegister: (e: CustomEvent<RegisterValues>) => void;
};

const meta = {
  title: 'Chat/RegisterForm',
  component: 'chat-register-form',
  tags: ['autodocs'],
  args: {
    heading: 'Hi! Tell us who you are',
    lede: "We'll use these details to reply to you.",
    submitLabel: 'Start chatting',
    hint: 'We only use your details to answer this conversation.',
    values: {},
    onRegister: fn(),
  },
  render: (args) => html`
    <div style="max-width: 370px; border: 1px solid light-dark(#dad7e3, #34313d); border-radius: 12px; overflow: hidden">
      <chat-register-form
        heading=${args.heading}
        lede=${args.lede}
        submit-label=${args.submitLabel}
        hint=${args.hint}
        .values=${args.values}
        @chat-register=${args.onRegister}
      ></chat-register-form>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const fields = (canvasElement: HTMLElement) => {
  const form = canvasElement.querySelector('chat-register-form')!;
  const field = (name: string) =>
    form.shadowRoot!.querySelector<ChatTextField>(`chat-text-field[name="${name}"]`)!;
  const input = (name: string) => field(name).shadowRoot!.querySelector('input')!;
  const submit = form.shadowRoot!.querySelector('chat-button')!.shadowRoot!.querySelector('button')!;
  return { field, input, submit };
};

export const Empty: Story = {};

/** Submitting empty shows every error and does not fire `chat-register`. */
export const ValidationErrors: Story = {
  play: async ({ canvasElement, args }) => {
    const { field, submit } = fields(canvasElement);
    await userEvent.click(submit);
    await waitFor(() => expect(field('name').error).not.toBe(''));
    await expect(field('email').error).not.toBe('');
    await expect(field('phone').error).not.toBe('');
    await expect(args.onRegister).not.toHaveBeenCalled();
  },
};

/** Fill all three fields and press Enter in the last one to submit. */
export const SuccessfulSubmit: Story = {
  play: async ({ canvasElement, args }) => {
    const { input } = fields(canvasElement);
    await userEvent.type(input('name'), 'Carlos Mendoza');
    await userEvent.type(input('email'), 'Carlos@Example.com');
    await userEvent.type(input('phone'), '+52 55 1234 5678{Enter}');
    await expect(args.onRegister).toHaveBeenCalledOnce();
    const event = (args.onRegister as ReturnType<typeof fn>).mock.calls[0][0] as CustomEvent;
    await expect(event.detail).toEqual({
      name: 'Carlos Mendoza',
      email: 'carlos@example.com',
      phone: '+52 55 1234 5678',
    });
  },
};

/** Pre-filled, as when a visitor edits their details. */
export const Prefilled: Story = {
  args: { values: demoUser, heading: 'Update your details', submitLabel: 'Save and continue' },
};
