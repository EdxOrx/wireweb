import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { fn } from 'storybook/test';
import './chat-text-field';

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
    placeholder: 'Carlos Mendoza',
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

export const Filled: Story = { args: { value: 'Carlos Mendoza' } };

export const WithHint: Story = {
  args: {
    label: 'Phone number',
    type: 'tel',
    placeholder: '+52 55 1234 5678',
    hint: 'Include your country code.',
  },
};

export const WithError: Story = {
  args: {
    label: 'Email',
    type: 'email',
    value: 'carlos@',
    error: 'Enter a valid email, like name@example.com.',
  },
};

export const Disabled: Story = { args: { value: 'Carlos Mendoza', disabled: true } };
