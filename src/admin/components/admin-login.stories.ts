import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { AdminCredentials } from '../types.js';
import './admin-login.js';

type Args = {
  brand: string;
  name: string;
  error: string;
  busy: boolean;
  onSignIn: (e: CustomEvent<AdminCredentials>) => void;
};

const meta = {
  title: 'Admin/Login',
  component: 'admin-login',
  tags: ['autodocs'],
  parameters: { bare: true },
  args: { brand: 'Chat Inbox', name: '', error: '', busy: false, onSignIn: fn() },
  render: (args) => html`
    <admin-login
      brand=${args.brand}
      name=${args.name}
      error=${args.error}
      ?busy=${args.busy}
      @admin-sign-in=${args.onSignIn}
    ></admin-login>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const input = (canvasElement: HTMLElement, name: string) =>
  canvasElement
    .querySelector('admin-login')!
    .shadowRoot!.querySelector(`chat-text-field[name="${name}"]`)!
    .shadowRoot!.querySelector('input')!;

/** Fill the form and press Enter; the admin key can be revealed with "Show". */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.type(input(canvasElement, 'name'), 'John Doe');
    await userEvent.type(input(canvasElement, 'key'), 'secret-admin-key{Enter}');
    await waitFor(() => expect(args.onSignIn).toHaveBeenCalledOnce());
    const event = (args.onSignIn as ReturnType<typeof fn>).mock.calls[0][0] as CustomEvent;
    await expect(event.detail).toEqual({ name: 'John Doe', key: 'secret-admin-key' });
  },
};

/** For transports that sign in with an email and password, such as Supabase. */
export const EmailAndPassword: Story = {
  render: (args) => html`<admin-login sign-in-with="email" @admin-sign-in=${args.onSignIn}></admin-login>`,
  play: async ({ canvasElement, args }) => {
    await userEvent.type(input(canvasElement, 'email'), 'admin@example.com');
    await userEvent.type(input(canvasElement, 'key'), 'secret-password{Enter}');
    await waitFor(() => expect(args.onSignIn).toHaveBeenCalledOnce());
    const event = (args.onSignIn as ReturnType<typeof fn>).mock.calls[0][0] as CustomEvent;
    await expect(event.detail).toEqual({ name: '', email: 'admin@example.com', key: 'secret-password' });
  },
};

export const Busy: Story = { args: { name: 'John Doe', busy: true } };

export const ServerError: Story = {
  args: { name: 'John Doe', error: "That admin key isn't valid." },
};

export const WithHint: Story = {
  render: () => html`
    <admin-login>
      <div slot="hint">Demo mode: sample chats, no server. Any key works.</div>
    </admin-login>
  `,
};
