import { LitElement, html, css, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { base } from '../../components/shared/theme.js';
import { chatIcon } from '../../components/shared/icons.js';
import type { ChatTextField } from '../../components/chat-text-field.js';
import type { AdminCredentials } from '../types.js';
import '../../components/chat-text-field.js';
import '../../components/chat-button.js';

type Field = 'name' | 'email' | 'key';

/**
 * Sign-in card: the agent's display name and the admin key, or an email and password.
 *
 * @slot hint - Optional note under the button (e.g. demo credentials).
 * @fires admin-sign-in - `{ name, key }` on a valid submit, with `email` too when signing in with one.
 */
@customElement('admin-login')
export class AdminLogin extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: grid;
        place-items: center;
        min-height: 100%;
        padding: 32px max(16px, env(safe-area-inset-right, 0px)) 32px max(16px, env(safe-area-inset-left, 0px));
      }
      form {
        display: grid;
        gap: 18px;
        width: 100%;
        max-width: 380px;
        padding: 32px 28px;
        border: 1px solid var(--_line);
        border-radius: 14px;
        background: var(--_surface);
        box-shadow: 0 1px 2px var(--_shadow-color-near), 0 8px 24px var(--_shadow-color-near);
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .mark {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border-radius: 9px;
        background: var(--_accent);
        color: var(--_on-accent);
      }
      .mark svg {
        width: 18px;
        height: 18px;
      }
      .brand-name {
        font-family: var(--_font-display);
        font-weight: 700;
        font-size: 18px;
        letter-spacing: -0.01em;
      }
      h1 {
        margin: 0;
        font-family: var(--_font-display);
        font-size: 26px;
        line-height: 1.15;
        letter-spacing: -0.015em;
        text-wrap: balance;
      }
      .lede {
        margin: 6px 0 0;
        color: var(--_ink-soft);
      }
      .error {
        margin: 0;
        color: var(--_danger);
        font-size: 13px;
      }
      chat-button {
        display: flex;
      }
      .hint {
        padding: 10px 12px;
        border-radius: 9px;
        background: var(--_surface-2);
        color: var(--_ink-soft);
        font-size: 12.5px;
      }
    `,
  ];

  @property() brand = 'Chat Inbox';
  @property() heading = 'Sign in to the admin panel';
  @property() lede = 'Read and answer chats from your website visitors.';
  /** Error from the last attempt, e.g. a rejected key. */
  @property() error = '';
  /** Blocks submitting while signing in. Fields stay enabled so they keep focus. */
  @property({ type: Boolean, reflect: true }) busy = false;
  /** Pre-filled display name. */
  @property() name = '';
  /** Pre-filled email. */
  @property() email = '';
  /** Asks for a name and an admin key, or for an email and password. */
  @property({ attribute: 'sign-in-with' }) signInWith: 'key' | 'email' = 'key';

  @state() private values: Record<Field, string> = { name: '', email: '', key: '' };
  @state() private errors: Partial<Record<Field, string>> = {};
  @state() private hasHint = false;

  willUpdate(changed: PropertyValues<this>) {
    if (changed.has('name')) {
      this.values = { ...this.values, name: this.name };
    }
    if (changed.has('email')) {
      this.values = { ...this.values, email: this.email };
    }
  }

  render() {
    return html`
      <form novalidate @submit=${this.onSubmit}>
        <div class="brand">
          <div class="mark" aria-hidden="true">${chatIcon}</div>
          <span class="brand-name">${this.brand}</span>
        </div>
        <div>
          <h1>${this.heading}</h1>
          ${this.lede ? html`<p class="lede">${this.lede}</p>` : nothing}
        </div>
        ${this.usesEmail
          ? this.field('email', 'Admin email', 'email', 'you@example.com', 'username')
          : this.field('name', 'Your name', 'text', 'Shown to visitors on your replies', 'name')}
        ${this.field('key', this.usesEmail ? 'Admin password' : 'Admin key', 'password', '••••••••', 'current-password')}
        ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
        <chat-button type="submit" ?busy=${this.busy}>${this.busy ? 'Signing in…' : 'Sign in'}</chat-button>
        <span class="sr" role="status">${this.busy ? 'Signing in…' : ''}</span>
        <div class="hint" ?hidden=${!this.hasHint}>
          <slot
            name="hint"
            @slotchange=${(e: Event) =>
              (this.hasHint = (e.target as HTMLSlotElement).assignedNodes({ flatten: true }).length > 0)}
          ></slot>
        </div>
      </form>
    `;
  }

  private get usesEmail() {
    return this.signInWith === 'email';
  }

  private field(key: Field, label: string, type: 'text' | 'email' | 'password', placeholder: string, autocomplete: string) {
    return html`<chat-text-field
      name=${key}
      label=${label}
      type=${type}
      placeholder=${placeholder}
      autocomplete=${autocomplete}
      ?revealable=${type === 'password'}
      required
      .value=${this.values[key]}
      .error=${this.errors[key] ?? ''}
      @input=${(e: Event) => {
        this.values = { ...this.values, [key]: (e.target as ChatTextField).value };
        if (this.errors[key]) this.validate(key);
      }}
    ></chat-text-field>`;
  }

  private validate(key: Field) {
    const value = this.values[key].trim();
    let error = '';
    if (key === 'name' && !value) error = 'Enter the name visitors will see.';
    if (key === 'email' && !/^\S+@\S+$/.test(value)) error = 'Enter your admin email.';
    if (key === 'key' && !value) error = this.usesEmail ? 'Enter your admin password.' : 'Enter your admin key.';
    this.errors = { ...this.errors, [key]: error };
    return !error;
  }

  private onSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (this.busy) return;
    const invalid = ([this.usesEmail ? 'email' : 'name', 'key'] as Field[]).filter((key) => !this.validate(key));
    if (invalid.length) {
      this.updateComplete.then(() =>
        this.renderRoot.querySelector<HTMLElement>(`chat-text-field[name="${invalid[0]}"]`)?.focus(),
      );
      return;
    }
    const { name, email, key } = this.values;
    const detail: AdminCredentials = this.usesEmail ? { name: '', email: email.trim(), key } : { name: name.trim(), key };
    this.dispatchEvent(new CustomEvent('admin-sign-in', { detail, bubbles: true, composed: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-login': AdminLogin;
  }
}
