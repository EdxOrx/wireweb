import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { chevronDownIcon } from './shared/icons.js';
import { demoMessages, demoUser } from './shared/fixtures.js';
import './chat-panel.js';
import './chat-header.js';
import './chat-button.js';
import './chat-thread.js';
import './chat-composer.js';
import './chat-register-form.js';

type Args = { label: string };

const header = html`<chat-header slot="header" heading="Hilo Support" subtitle="We usually reply in a few minutes" status="online">
  <chat-button slot="actions" variant="ghost" square label="Minimize chat">${chevronDownIcon}</chat-button>
</chat-header>`;

const meta = {
  title: 'Chat/Panel',
  component: 'chat-panel',
  tags: ['autodocs'],
  args: { label: 'Hilo Support' },
  render: ({ label }) => html`
    <chat-panel label=${label}>
      ${header}
      <div style="display: grid; grid-template-rows: minmax(0, 1fr) auto">
        <chat-thread .messages=${demoMessages} current-user-id=${demoUser.id}></chat-thread>
        <chat-composer></chat-composer>
      </div>
    </chat-panel>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Conversation: Story = {};

export const Registration: Story = {
  render: ({ label }) => html`
    <chat-panel label=${label}>
      ${header}
      <chat-register-form></chat-register-form>
    </chat-panel>
  `,
};

/** Size is controlled with --chat-panel-width and --chat-panel-height. */
export const CustomSize: Story = {
  render: ({ label }) => html`
    <chat-panel label=${label} style="--chat-panel-width: 300px; --chat-panel-height: 360px">
      ${header}
      <div style="display: grid; grid-template-rows: minmax(0, 1fr) auto">
        <chat-thread .messages=${demoMessages} current-user-id=${demoUser.id}></chat-thread>
        <chat-composer></chat-composer>
      </div>
    </chat-panel>
  `,
};
