import { LitElement, html, css, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import type { RegisterValues } from './shared/types.js';
import type { ChatTextField } from './chat-text-field.js';
import './chat-text-field.js';
import './chat-button.js';

type Field = keyof RegisterValues;

/** Per-field text overrides; fields you leave out keep their defaults. */
export type FieldText = Partial<Record<Field, string>>;

const FIELDS: {
  key: Field;
  label: string;
  type: 'text' | 'email' | 'tel';
  autocomplete: string;
  inputmode: string;
  placeholder: string;
}[] = [
  { key: 'name', label: 'Name', type: 'text', autocomplete: 'name', inputmode: 'text', placeholder: 'John Doe' },
  { key: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'john@example.com' },
  { key: 'phone', label: 'Phone number', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '+1 (555) 123-4567' },
];

const VALIDATORS: Record<Field, (v: string) => string> = {
  name: (v) => (v.trim().length < 2 ? 'Enter your name (at least 2 characters).' : ''),
  email: (v) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Enter a valid email, like name@example.com.',
  phone: (v) => {
    if (!v.trim()) return 'Enter your phone number.';
    if (!/^[+\d\s().-]+$/.test(v.trim())) return 'Use digits, spaces, and an optional leading +.';
    const digits = v.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 15 ? '' : 'Phone numbers have 7 to 15 digits.';
  },
};

const EMPTY: RegisterValues = { name: '', email: '', phone: '' };

/**
 * "Tell us who you are" step: name, email and phone with inline validation.
 * Fields validate on blur, and re-validate as you type once they show an error.
 *
 * @fires chat-register - `{ name, email, phone }` (trimmed, email lowercased) on a valid submit.
 */
@customElement('chat-register-form')
export class ChatRegisterForm extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: grid;
        align-content: start;
        gap: 16px;
        min-height: 0;
        overflow-y: auto;
        padding: 20px 18px;
        background: var(--_surface);
      }
      h2 {
        margin: 0;
        font-family: var(--_font-display);
        font-size: 21px;
        line-height: 1.2;
        letter-spacing: -0.01em;
        text-wrap: balance;
      }
      .lede {
        margin: 4px 0 0;
        color: var(--_ink-soft);
        font-size: 13.5px;
      }
      form {
        display: grid;
        gap: 13px;
      }
      .error {
        margin: 0;
        color: var(--_danger);
        font-size: 13px;
      }
      .hint {
        margin: 0;
        color: var(--_ink-soft);
        font-size: 12px;
      }
    `,
  ];

  @property() heading = 'Hi! Tell us who you are';
  @property() lede = "We'll use these details to reply to you.";
  @property({ attribute: 'submit-label' }) submitLabel = 'Start chatting';
  /** Blocks submitting and shows `busy-label` on the button, e.g. while your server starts the chat. */
  @property({ type: Boolean, reflect: true }) busy = false;
  @property({ attribute: 'busy-label' }) busyLabel = 'Starting…';
  /** Error for the whole form, e.g. from your server. */
  @property() error = '';
  /** Small print under the button. */
  @property() hint = '';
  /** Pre-filled values, e.g. when the user edits their details. */
  @property({ attribute: false }) values: Partial<RegisterValues> = EMPTY;
  /** Placeholder overrides, e.g. `{ name: 'Jane Smith' }`. As an attribute, pass JSON. */
  @property({ type: Object }) placeholders: FieldText = {};
  /** Label overrides, e.g. `{ phone: 'Mobile' }`. As an attribute, pass JSON. */
  @property({ type: Object }) labels: FieldText = {};

  @state() private data: RegisterValues = { ...EMPTY };
  @state() private errors: Partial<Record<Field, string>> = {};

  willUpdate(changed: PropertyValues<this>) {
    if (changed.has('values')) {
      this.data = { ...EMPTY, ...this.values };
      this.errors = {};
    }
  }

  render() {
    return html`
      <div>
        <h2>${this.heading}</h2>
        ${this.lede ? html`<p class="lede">${this.lede}</p>` : nothing}
      </div>
      <form novalidate @submit=${this.onSubmit}>
        ${FIELDS.map(
          (f) => html`<chat-text-field
            name=${f.key}
            label=${this.labels[f.key] ?? f.label}
            type=${f.type}
            autocomplete=${f.autocomplete}
            inputmode=${f.inputmode}
            placeholder=${this.placeholders[f.key] ?? f.placeholder}
            required
            .value=${this.data[f.key]}
            .error=${this.errors[f.key] ?? ''}
            @input=${(e: Event) => this.onInput(f.key, e)}
            @focusout=${() => this.data[f.key] && this.check(f.key)}
          ></chat-text-field>`,
        )}
        ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
        <chat-button type="submit" ?busy=${this.busy}>${this.busy ? this.busyLabel : this.submitLabel}</chat-button>
        <span class="sr" role="status">${this.busy ? this.busyLabel : ''}</span>
        ${this.hint ? html`<p class="hint">${this.hint}</p>` : nothing}
      </form>
    `;
  }

  private onInput(key: Field, e: Event) {
    this.data = { ...this.data, [key]: (e.target as ChatTextField).value };
    if (this.errors[key]) this.check(key);
  }

  private check(key: Field) {
    const error = VALIDATORS[key](this.data[key]);
    this.errors = { ...this.errors, [key]: error };
    return !error;
  }

  private onSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (this.busy) return;
    const invalid = FIELDS.map((f) => f.key).filter((key) => !this.check(key));
    if (invalid.length) {
      this.updateComplete.then(() =>
        this.renderRoot.querySelector<ChatTextField>(`chat-text-field[name="${invalid[0]}"]`)?.focus(),
      );
      return;
    }
    const detail: RegisterValues = {
      name: this.data.name.trim(),
      email: this.data.email.trim().toLowerCase(),
      phone: this.data.phone.trim(),
    };
    this.dispatchEvent(new CustomEvent('chat-register', { detail, bubbles: true, composed: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-register-form': ChatRegisterForm;
  }
}
