import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { base } from './shared/theme.js';

/**
 * Short status message pinned to the bottom of the viewport. Call `show()`;
 * it hides itself after `duration` ms. Announced politely to screen readers.
 */
@customElement('chat-toast')
export class ChatToast extends LitElement {
  static styles = [
    base,
    css`
      :host {
        position: fixed;
        left: 50%;
        bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        z-index: 2147483001;
        transform: translateX(-50%);
        max-width: calc(100% - 32px);
      }
      .toast {
        padding: 10px 16px;
        border-radius: var(--_radius);
        background: var(--_ink);
        color: var(--_bg);
        font-weight: 500;
        box-shadow: var(--_shadow);
      }
      @keyframes in {
        from {
          transform: translateY(8px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: no-preference) {
        .toast {
          animation: in 0.18s ease-out;
        }
      }
    `,
  ];

  /** How long a message stays visible, in ms. */
  @property({ type: Number }) duration = 2600;

  @state() private text = '';
  private timer?: ReturnType<typeof setTimeout>;
  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'status';
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.text = '';
  }

  show(text: string) {
    this.text = text;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.text = ''), this.duration);
  }

  render() {
    return this.text ? html`<div class="toast">${this.text}</div>` : null;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-toast': ChatToast;
  }
}
