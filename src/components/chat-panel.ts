import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';

/**
 * The chat window shell: a card with a header row and a body that fills the
 * rest. Pops in whenever it goes from `hidden` to visible.
 *
 * @slot header - Usually a `chat-header`.
 * @slot - The body, e.g. `chat-register-form` or thread + composer.
 * @cssprop --chat-panel-width - Default 370px.
 * @cssprop --chat-panel-height - Default min(580px, 100dvh - 120px).
 * @cssprop --chat-panel-origin - Transform origin of the pop animation.
 */
@customElement('chat-panel')
export class ChatPanel extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-columns: minmax(0, 1fr);
        width: var(--chat-panel-width, 370px);
        height: var(--chat-panel-height, min(580px, calc(100dvh - 120px)));
        overflow: hidden;
        background: var(--_surface);
        color: var(--_ink);
        border: 1px solid var(--_line);
        border-radius: 18px;
        box-shadow: var(--_shadow);
        transform-origin: var(--chat-panel-origin, bottom left);
      }
      ::slotted(:not([slot])) {
        grid-row: 2;
        min-height: 0;
      }
      @keyframes pop {
        from {
          transform: scale(0.9) translateY(8px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: no-preference) {
        :host {
          animation: pop 0.2s cubic-bezier(0.2, 0.9, 0.3, 1.2);
        }
      }
    `,
  ];

  /** Accessible name of the dialog. */
  @property() label = 'Chat';

  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'dialog';
    this.internals.ariaLabel = this.label;
  }

  render() {
    return html`<slot name="header"></slot><slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-panel': ChatPanel;
  }
}
