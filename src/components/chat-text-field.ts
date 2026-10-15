import { LitElement, html, css, nothing } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { base } from './shared/theme';

/**
 * Labelled text input with hint and error message.
 *
 * Form-associated: it submits its `value` under `name` with the surrounding
 * <form>, and pressing Enter submits that form. Fires `input` (native,
 * bubbles out of the shadow root) and `change`.
 *
 * @csspart label
 * @csspart input
 */
@customElement('chat-text-field')
export class ChatTextField extends LitElement {
  static formAssociated = true;
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: grid;
        gap: 5px;
      }
      label {
        font-weight: 600;
        font-size: 13px;
      }
      input {
        width: 100%;
        padding: 10px 12px;
        background: var(--_bg);
        border: 1px solid var(--_line);
        border-radius: var(--_radius);
        transition:
          border-color 0.15s,
          box-shadow 0.15s;
      }
      input::placeholder {
        color: var(--_ink-soft);
        opacity: 0.8;
      }
      input:focus {
        border-color: var(--_accent);
        outline: none;
        box-shadow: 0 0 0 3px var(--_accent-ring);
      }
      input[aria-invalid='true'] {
        border-color: var(--_danger);
      }
      input:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      .hint,
      .error {
        font-size: 12px;
      }
      .hint {
        color: var(--_ink-soft);
      }
      .error {
        color: var(--_danger);
      }
      .error:empty {
        display: none;
      }
      @media (max-width: 480px) {
        /* Stops iOS from zooming in on focus. */
        input {
          font-size: 16px;
        }
      }
    `,
  ];

  @property() label = '';
  @property() name = '';
  @property() type: 'text' | 'email' | 'tel' | 'url' | 'password' | 'search' = 'text';
  @property() value = '';
  @property() placeholder = '';
  @property() autocomplete = '';
  @property() inputmode = '';
  @property() hint = '';
  /** Error message. Non-empty marks the field invalid. */
  @property() error = '';
  @property({ type: Boolean }) required = false;
  @property({ type: Boolean, reflect: true }) disabled = false;

  @query('input') private input!: HTMLInputElement;
  private internals = this.attachInternals();

  render() {
    const describedBy = [this.hint && 'hint', this.error && 'error'].filter(Boolean).join(' ');
    return html`
      <label part="label" for="input">${this.label}</label>
      <input
        part="input"
        id="input"
        type=${this.type}
        .value=${live(this.value)}
        placeholder=${this.placeholder || nothing}
        autocomplete=${(this.autocomplete || nothing) as never}
        inputmode=${this.inputmode || nothing}
        ?required=${this.required}
        ?disabled=${this.disabled}
        aria-invalid=${this.error ? 'true' : 'false'}
        aria-describedby=${describedBy || nothing}
        @input=${this.onInput}
        @change=${this.onChange}
        @keydown=${this.onKeydown}
      />
      ${this.hint ? html`<div class="hint" id="hint">${this.hint}</div>` : nothing}
      <div class="error" id="error" aria-live="polite">${this.error}</div>
    `;
  }

  updated() {
    this.internals.setFormValue(this.value);
    if (this.error) this.internals.setValidity({ customError: true }, this.error, this.input);
    else this.internals.setValidity({});
  }

  formResetCallback() {
    this.value = '';
  }

  formStateRestoreCallback(state: string) {
    this.value = state;
  }

  private onInput() {
    this.value = this.input.value;
  }

  // `change` is not composed, so it would stop at the shadow root.
  private onChange() {
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.isComposing) this.internals.form?.requestSubmit();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-text-field': ChatTextField;
  }
}
