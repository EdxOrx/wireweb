import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent } from 'storybook/test';
import type { TabOption } from './chat-tabs.js';
import './chat-tabs.js';

type Args = { tabs: TabOption[]; value: string; onChange: (e: CustomEvent<{ value: string }>) => void };

const meta = {
  title: 'Chat/Tabs',
  component: 'chat-tabs',
  tags: ['autodocs'],
  args: {
    tabs: [
      { value: 'all', label: 'All' },
      { value: 'unread', label: 'Unread', count: 3 },
    ],
    value: 'all',
    onChange: fn(),
  },
  render: ({ tabs, value, onChange }) => html`
    <div style="max-width: 300px">
      <chat-tabs label="Filter chats" .tabs=${tabs} value=${value} @chat-tab-change=${onChange}></chat-tabs>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Click a tab, or use the arrow keys. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const tabs = canvasElement.querySelector('chat-tabs')!.shadowRoot!.querySelectorAll('button');
    await expect(tabs[1]).toHaveAccessibleName('Unread 3');
    await userEvent.click(tabs[1]);
    await expect(args.onChange).toHaveBeenCalledOnce();
    await expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    await userEvent.keyboard('{ArrowLeft}');
    await expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  },
};

export const ThreeTabs: Story = {
  args: {
    tabs: [
      { value: 'open', label: 'Open', count: 12 },
      { value: 'mine', label: 'Mine', count: 4 },
      { value: 'closed', label: 'Closed' },
    ],
    value: 'mine',
  },
};
