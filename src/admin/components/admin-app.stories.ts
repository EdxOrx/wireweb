import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, userEvent, waitFor } from 'storybook/test';
import { MockAdminTransport } from '../transports/mock.js';
import type { AdminApp } from './admin-app.js';
import './admin-app.js';

type Args = {
  brand: string;
  primary: string;
  primaryDark: string;
  /** Ms between simulated visitor messages (0 = off). */
  interval: number;
};

const meta = {
  title: 'Admin/App',
  component: 'admin-app',
  tags: ['autodocs'],
  parameters: {
    bare: true,
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
  argTypes: { primary: { control: 'color' }, primaryDark: { control: 'color' } },
  args: { brand: 'Chat Inbox', primary: '', primaryDark: '', interval: 20_000 },
  beforeEach: () => {
    // Each story starts signed out with a clean inbox.
    sessionStorage.removeItem('chat-admin.session');
    localStorage.removeItem('chat-admin.visitors');
    localStorage.removeItem('chat-admin.last-read');
    localStorage.removeItem('chat-admin.prefs');
  },
  render: (args, { globals }) => html`
    <admin-app
      style="height: 100vh"
      theme=${globals.theme}
      brand=${args.brand}
      primary=${args.primary}
      primary-dark=${args.primaryDark}
      .transport=${new MockAdminTransport({ interval: args.interval, latency: 300 })}
    >
      <div slot="login-hint">Mock transport: any name and key work (except the key <b>wrong</b>).</div>
    </admin-app>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const signIn = async (canvasElement: HTMLElement, key = 'demo') => {
  const app = canvasElement.querySelector('admin-app')!;
  const login = app.shadowRoot!.querySelector('admin-login')!;
  const input = (name: string) =>
    login.shadowRoot!.querySelector(`chat-text-field[name="${name}"]`)!.shadowRoot!.querySelector('input')!;
  await userEvent.type(input('name'), 'John Doe');
  await userEvent.type(input('key'), `${key}{Enter}`);
  return app;
};

/** Sign in with any values to explore the inbox. New messages arrive every 20s. */
export const SignIn: Story = {};

/** Signs in, opens a chat and replies; the online visitor "reads" it. */
export const Inbox: Story = {
  args: { interval: 0 },
  play: async ({ canvasElement }) => {
    const app = (await signIn(canvasElement)) as AdminApp;
    await waitFor(() => expect(app.inbox.phase).toBe('ready'), { timeout: 3000 });
    await expect(app.inbox.me.name).toBe('John Doe');
    // On a fresh device, chats whose last message is from the visitor start unread.
    await expect(app.inbox.list.filter((c) => c.unread)).toHaveLength(5);

    await app.updateComplete;
    const list = app.shadowRoot!.querySelector('admin-conversation-list')!;
    const first = list.shadowRoot!.querySelector('admin-conversation-item')!;
    await userEvent.click(first.shadowRoot!.querySelector('button')!);
    await waitFor(() => expect(app.inbox.active?.name).toBe('María González'));
    await expect(app.inbox.active?.unread).toBe(false);

    const view = app.shadowRoot!.querySelector('admin-conversation-view')!;
    await view.updateComplete;
    const textarea = view.shadowRoot!.querySelector('chat-composer')!.shadowRoot!.querySelector('textarea')!;
    await userEvent.type(textarea, 'Yes! Pro includes up to 10 members.{Enter}');
    await waitFor(() => expect(app.inbox.active?.messages.at(-1)?.status).toBe('seen'), { timeout: 4000 });
  },
};

/** The innermost focused element, looking into shadow roots. */
const focused = () => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
};

/** Keyboard focus follows every change of view instead of falling back to the page. */
export const KeepsFocus: Story = {
  args: { interval: 0 },
  play: async ({ canvasElement }) => {
    const app = (await signIn(canvasElement)) as AdminApp;
    await waitFor(() => expect(focused()?.textContent).toBe('Chats'), { timeout: 3000 });

    const list = app.shadowRoot!.querySelector('admin-conversation-list')!;
    const row = list.shadowRoot!.querySelector('admin-conversation-item')!.shadowRoot!.querySelector('button')!;
    row.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(focused()?.localName).toBe('textarea'));

    const header = app
      .shadowRoot!.querySelector('admin-conversation-view')!
      .shadowRoot!.querySelector('admin-conversation-header')!;
    header.shadowRoot!.querySelector('.mark')!.shadowRoot!.querySelector('button')!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(focused()).toBe(row));

    list.shadowRoot!.querySelector('chat-button')!.shadowRoot!.querySelector('button')!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(focused()?.localName).toBe('input'));
  },
};

export const WrongKey: Story = {
  play: async ({ canvasElement }) => {
    const app = await signIn(canvasElement, 'wrong');
    await waitFor(() => expect(app.inbox.error).toContain("isn't valid"), { timeout: 3000 });
    await expect(focused()?.localName).toBe('input');
  },
};

export const CustomBrand: Story = {
  args: { brand: 'Verde Support', primary: '#0b6b4d', primaryDark: '#3fbf8f' },
};
