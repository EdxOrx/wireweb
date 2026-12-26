import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, type ChatStrings } from './shared/strings.js';

/** "Ana is typing" with animated dots. */
@customElement('chat-typing-indicator')
export class ChatTypingIndicator extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--_ink-soft);
        font-size: 12.5px;
      }
      .dots {
        display: inline-flex;
        gap: 3px;
        padding: 7px 9px;
        border-radius: 12px;
        background: var(--_surface-2);
      }
      .dots span {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        opacity: 0.5;
      }
      @keyframes bounce {
        0%,
        60%,
        100% {
          transform: none;
          opacity: 0.5;
        }
        30% {
          transform: translateY(-3px);
          opacity: 1;
        }
      }
      @media (prefers-reduced-motion: no-preference) {
        .dots span {
          animation: bounce 1.2s infinite;
        }
        .dots span:nth-child(2) {
          animation-delay: 0.15s;
        }
        .dots span:nth-child(3) {
          animation-delay: 0.3s;
        }
      }
    `,
  ];

  /** Who is typing. Empty shows only the dots. */
  @property() name = '';
  /** All texts. To change a few, spread `DEFAULT_STRINGS` first. */
  @property({ attribute: false }) strings: ChatStrings = DEFAULT_STRINGS;

  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'status';
  }

  render() {
    return html`
      <span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>
      <span>${this.strings.typing(this.name)}</span>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-typing-indicator': ChatTypingIndicator;
  }
}
