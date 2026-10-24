import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { demoUser } from './shared/fixtures.js';
import type { RegisterValues } from './shared/types.js';
import type { ChatTextField } from './chat-text-field.js';
import type { FieldText } from './chat-register-form.js';
import './chat-register-form.js';

type Args = {
  heading: string;
  lede: string;
  submitLabel: string;
  hint: string;
  values: Partial<RegisterValues>;
  placeholders: FieldText;
  labels: FieldText;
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
    placeholders: {},
    labels: {},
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
        .placeholders=${args.placeholders}
        .labels=${args.labels}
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
    await userEvent.type(input('name'), 'John Doe');
    await userEvent.type(input('email'), 'John@Example.com');
    await userEvent.type(input('phone'), '+1 (555) 123-4567{Enter}');
    await expect(args.onRegister).toHaveBeenCalledOnce();
    const event = (args.onRegister as ReturnType<typeof fn>).mock.calls[0][0] as CustomEvent;
    await expect(event.detail).toEqual({
      name: 'John Doe',
      email: 'john@example.com',
      phone: '+1 (555) 123-4567',
    });
  },
};

/** Pre-filled, as when a visitor edits their details. */
export const Prefilled: Story = {
  args: { values: demoUser, heading: 'Update your details', submitLabel: 'Save and continue' },
};

/** Override any placeholder or label; the ones you leave out keep their defaults. */
export const CustomText: Story = {
  args: {
    heading: '¡Hola! Cuéntanos quién eres',
    lede: 'Usaremos estos datos para responderte.',
    submitLabel: 'Empezar a chatear',
    hint: '',
    placeholders: { name: 'Juan Pérez', email: 'juan@ejemplo.com' },
    labels: { name: 'Nombre', email: 'Correo', phone: 'Teléfono' },
  },
  play: async ({ canvasElement }) => {
    const { field, input } = fields(canvasElement);
    await expect(input('name').placeholder).toBe('Juan Pérez');
    await expect(field('phone').label).toBe('Teléfono');
    // Not overridden, so the default stays.
    await expect(input('phone').placeholder).toBe('+1 (555) 123-4567');
  },
};
