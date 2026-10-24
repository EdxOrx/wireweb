import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { fn } from 'storybook/test';
import './chat-text-field.js';

type Args = {
  label: string;
  type: 'text' | 'email' | 'tel';
  value: string;
  placeholder: string;
  hint: string;
  error: string;
  disabled: boolean;
  onInput: (e: Event) => void;
};

const meta = {
  title: 'Chat/TextField',
  component: 'chat-text-field',
  tags: ['autodocs'],
  argTypes: {
    type: { control: 'inline-radio', options: ['text', 'email', 'tel'] },
  },
  args: {
    label: 'Name',
    type: 'text',
    value: '',
    placeholder: 'John Doe',
    hint: '',
    error: '',
    disabled: false,
    onInput: fn(),
  },
  render: (args) => html`
    <div style="max-width: 334px">
      <chat-text-field
        label=${args.label}
        type=${args.type}
        .value=${args.value}
        placeholder=${args.placeholder}
        hint=${args.hint}
        error=${args.error}
        ?disabled=${args.disabled}
        @input=${args.onInput}
      ></chat-text-field>
    </div>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Filled: Story = { args: { value: 'John Doe' } };

export const WithHint: Story = {
  args: {
    label: 'Phone number',
    type: 'tel',
    placeholder: '+1 (555) 123-4567',
    hint: 'Include your country code.',
  },
};

export const WithError: Story = {
  args: {
    label: 'Email',
    type: 'email',
    value: 'john@',
    error: 'Enter a valid email, like name@example.com.',
  },
};

export const Disabled: Story = { args: { value: 'John Doe', disabled: true } };

/** `revealable` adds a Show/Hide toggle to password fields. */
export const Password: Story = {
  args: { label: 'Admin key', placeholder: '••••••••', value: 'super-secret' },
  render: (args) => html`
    <div style="max-width: 334px">
      <chat-text-field label=${args.label} type="password" revealable .value=${args.value} placeholder=${args.placeholder}></chat-text-field>
    </div>
  `,
};

/** `hide-label` keeps the label for screen readers only, e.g. for search boxes. */
export const Search: Story = {
  render: () => html`
    <div style="max-width: 334px">
      <chat-text-field type="search" label="Search chats" hide-label placeholder="Search by name or message"></chat-text-field>
    </div>
  `,
};
