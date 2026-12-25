import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { ADMIN_ID, sampleConversations } from '../fixtures.js';
import type { ConnectionState, InboxConversation } from '../types.js';
import './admin-conversation-list.js';

type Args = {
  conversations: InboxConversation[];
  activeId: string;
  meName: string;
  connection: ConnectionState | '';
  onSelect: (e: CustomEvent<{ id: string }>) => void;
  onSignOut: () => void;
};

const meta = {
  title: 'Admin/ConversationList',
  component: 'admin-conversation-list',
  tags: ['autodocs'],
  parameters: { bare: true },
  argTypes: { connection: { control: 'inline-radio', options: ['', 'connected', 'reconnecting'] } },
  args: {
    conversations: sampleConversations,
    activeId: 'lucia',
    meName: 'John Doe',
    connection: 'connected',
    onSelect: fn(),
    onSignOut: fn(),
  },
  render: (args) => html`
    <admin-conversation-list
      style="width: 340px; height: 640px; border-right: 1px solid light-dark(#dad7e3, #34313d)"
      .conversations=${args.conversations}
      active-id=${args.activeId}
      me-id=${ADMIN_ID}
      me-name=${args.meName}
      connection=${args.connection}
      @admin-select=${args.onSelect}
      @admin-sign-out=${args.onSignOut}
    ></admin-conversation-list>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const parts = (canvasElement: HTMLElement) => {
  const root = canvasElement.querySelector('admin-conversation-list')!.shadowRoot!;
  return {
    items: () => root.querySelectorAll('admin-conversation-item'),
    search: root.querySelector('chat-text-field')!.shadowRoot!.querySelector('input')!,
    tabs: root.querySelector('chat-tabs')!.shadowRoot!.querySelectorAll('button'),
  };
};

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const { items } = parts(canvasElement);
    await userEvent.click(items()[0].shadowRoot!.querySelector('button')!);
    await expect(args.onSelect).toHaveBeenCalledOnce();
  },
};

/** Search matches names, emails and message text. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const { search, items } = parts(canvasElement);
    await userEvent.type(search, 'csv');
    await waitFor(() => expect(items()).toHaveLength(1));
    await expect(items()[0].name).toBe('Tom Becker');
    const status = canvasElement.querySelector('admin-conversation-list')!.shadowRoot!.querySelector('.sr[role="status"]')!;
    await expect(status.textContent).toBe('1 chat matches your search.');
    await userEvent.type(search, 'zzz');
    await waitFor(() => expect(status.textContent).toBe('No chats match your search.'));
  },
};

export const UnreadFilter: Story = {
  play: async ({ canvasElement }) => {
    const { tabs, items } = parts(canvasElement);
    await userEvent.click(tabs[1]);
    await waitFor(() => expect(items()).toHaveLength(2));
  },
};

export const Empty: Story = { args: { conversations: [] } };

export const Reconnecting: Story = { args: { connection: 'reconnecting' } };
