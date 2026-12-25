import { LitElement, html, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';

/**
 * Button with `primary` (filled brand color), `ghost` (transparent, inherits
 * text color) and `outline` (bordered, compact) variants. `square` makes an icon-only button; give it a
 * `label` so screen readers can name it.
 *
 * Form-associated: `type="submit"` submits the surrounding <form>, even when
 * that form lives in another component's shadow root.
 *
 * @cssprop --chat-button-size - Width/height of `square` buttons (default 40px).
 * @csspart button - The native button.
 */
@customElement('chat-button')
export class ChatButton extends LitElement {
  static formAssociated = true;
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: inline-flex;
      }
      button {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        border: 0;
        border-radius: var(--_radius);
        padding: 11px 16px;
        cursor: pointer;
        font-weight: 600;
        line-height: 1.2;
        background: var(--_accent);
        color: var(--_on-accent);
        transition:
          filter 0.15s,
          background-color 0.15s,
          opacity 0.15s;
      }
      button:hover:not(:disabled, [aria-disabled]) {
        filter: brightness(1.07);
      }
      button:active:not(:disabled) {
        filter: brightness(0.95);
      }
      button:disabled,
      :host([busy]) button {
        opacity: 0.45;
        cursor: not-allowed;
      }
      :host([variant='ghost']) button {
        background: transparent;
        color: inherit;
      }
      :host([variant='ghost']) button:hover:not(:disabled) {
        filter: none;
        background: color-mix(in srgb, currentColor 14%, transparent);
      }
      :host([variant='outline']) button {
        padding: 7px 10px;
        gap: 6px;
        background: transparent;
        color: var(--_ink-soft);
        border: 1px solid var(--_line);
        font-size: 12.5px;
      }
      :host([variant='outline']) button:hover:not(:disabled) {
        filter: none;
        color: var(--_ink);
        background: var(--_surface-2);
      }
      :host([variant='outline']) ::slotted(svg) {
        width: 14px;
        height: 14px;
      }
      :host([square]) button {
        padding: 0;
        width: var(--chat-button-size, 40px);
        height: var(--chat-button-size, 40px);
        border-radius: calc(var(--_radius) + 2px);
      }
      ::slotted(svg) {
        width: 18px;
        height: 18px;
        flex: none;
      }
      @media (prefers-reduced-motion: reduce) {
        button {
          transition: none;
        }
      }
    `,
  ];

  @property({ reflect: true }) variant: 'primary' | 'ghost' | 'outline' = 'primary';
  @property({ type: Boolean, reflect: true }) square = false;
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Ignores clicks like `disabled`, but keeps keyboard focus: for actions in progress. */
  @property({ type: Boolean, reflect: true }) busy = false;
  @property() type: 'button' | 'submit' = 'button';
  /** Accessible name and tooltip. Required for icon-only buttons. */
  @property() label = '';

  private internals = this.attachInternals();

  render() {
    return html`<button
      part="button"
      type="button"
      ?disabled=${this.disabled}
      aria-disabled=${this.busy ? 'true' : nothing}
      aria-label=${this.label || nothing}
      title=${this.label || nothing}
      @click=${this.onClick}
    >
      <slot></slot>
    </button>`;
  }

  private onClick(e: MouseEvent) {
    if (this.disabled || this.busy) {
      e.stopPropagation();
      return;
    }
    if (this.type === 'submit') this.internals.form?.requestSubmit();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-button': ChatButton;
  }
}
