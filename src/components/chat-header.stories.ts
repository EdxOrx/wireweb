import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect } from 'storybook/test';
import { chevronDownIcon } from './shared/icons.js';
import type { PresenceStatus } from './shared/types.js';
import './chat-header.js';
import './chat-button.js';

type Args = { heading: string; subtitle: string; status: PresenceStatus | ''; mark: string };

const meta = {
  title: 'Chat/Header',
  component: 'chat-header',
  tags: ['autodocs'],
  argTypes: {
    status: { control: 'inline-radio', options: ['', 'online', 'away', 'offline'] },
  },
  args: { heading: 'Hilo Support', subtitle: 'We usually reply in a few minutes', status: 'online', mark: '' },
  render: (args) => html`
    <div style="max-width: 370px">
      <chat-header heading=${args.heading} subtitle=${args.subtitle} status=${args.status} mark=${args.mark}>
        <chat-button slot="actions" variant="ghost" square label="Minimize chat">${chevronDownIcon}</chat-button>
      </chat-header>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

/** The status is written out, so it doesn't depend on the color of the dot. */
export const Away: Story = {
  args: { status: 'away', subtitle: 'Replies may take a few hours' },
  play: async ({ canvasElement }) => {
    const sub = canvasElement.querySelector('chat-header')!.shadowRoot!.querySelector<HTMLElement>('.sub')!;
    await expect(sub.innerText.trim()).toBe('Away · Replies may take a few hours');
  },
};

export const Offline: Story = { args: { status: 'offline', subtitle: 'Leave a message and we will email you' } };

export const LongSubtitle: Story = {
  args: { subtitle: 'Our team is available Monday to Friday, 9:00 to 18:00 Mexico City time' },
};

/** Put an image in the `logo` slot to replace the letter mark. */
export const CustomLogo: Story = {
  render: (args) => html`
    <div style="max-width: 370px">
      <chat-header heading=${args.heading} subtitle=${args.subtitle} status=${args.status}>
        <img
          slot="logo"
          alt=""
          src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23f59e0b'/%3E%3Ccircle cx='16' cy='16' r='8' fill='white'/%3E%3C/svg%3E"
        />
        <chat-button slot="actions" variant="ghost" square label="Minimize chat">${chevronDownIcon}</chat-button>
      </chat-header>
    </div>
  `,
};
