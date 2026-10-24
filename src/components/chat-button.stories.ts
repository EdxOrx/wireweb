import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { fn } from 'storybook/test';
import { chevronDownIcon, sendIcon, signOutIcon, userIcon } from './shared/icons.js';
import './chat-button.js';
import './chat-header.js';

type Args = {
  label: string;
  text: string;
  variant: 'primary' | 'ghost' | 'outline';
  square: boolean;
  disabled: boolean;
  onClick: (e: Event) => void;
};

const meta = {
  title: 'Chat/Button',
  component: 'chat-button',
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'ghost', 'outline'] },
  },
  args: {
    text: 'Start chatting',
    label: '',
    variant: 'primary',
    square: false,
    disabled: false,
    onClick: fn(),
  },
  render: ({ text, label, variant, square, disabled, onClick }) =>
    html`<chat-button
      variant=${variant}
      label=${label}
      ?square=${square}
      ?disabled=${disabled}
      @click=${onClick}
      >${text}</chat-button
    >`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Primary: Story = {};

export const Disabled: Story = { args: { disabled: true } };

/** The composer's send button: square, icon only, labelled for screen readers. */
export const Send: Story = {
  args: { square: true, label: 'Send' },
  render: ({ label, square, disabled, onClick }) =>
    html`<chat-button label=${label} ?square=${square} ?disabled=${disabled} @click=${onClick}
      >${sendIcon}</chat-button
    >`,
};

/** Ghost buttons inherit the text color, so they work on the brand-colored header. */
export const GhostInHeader: Story = {
  render: ({ onClick }) => html`
    <chat-header heading="Hilo Support" subtitle="Ghost buttons in the actions slot" style="max-width: 370px">
      <chat-button slot="actions" variant="ghost" square label="Change your details" @click=${onClick}
        >${userIcon}</chat-button
      >
      <chat-button slot="actions" variant="ghost" square label="Minimize chat" @click=${onClick}
        >${chevronDownIcon}</chat-button
      >
    </chat-header>
  `,
};

/** Compact bordered button for secondary actions, e.g. "Sign out" in the admin inbox. */
export const Outline: Story = {
  render: ({ onClick }) => html`<chat-button variant="outline" @click=${onClick}>${signOutIcon} Sign out</chat-button>`,
};
