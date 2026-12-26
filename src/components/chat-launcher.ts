import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, type ChatStrings } from './shared/strings.js';
import { chatIcon, closeIcon } from './shared/icons.js';
import './chat-badge.js';

/** Higher counts show as "9+". */
const MAX_UNREAD = 9;

/**
 * Round floating button that opens and closes the chat. It does not position
 * itself; `chat-widget` pins it to a corner.
 *
 * @fires chat-toggle - `{ open }` with the new state after a click.
 * @csspart button
 */
@customElement('chat-launcher')
export class ChatLauncher extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: inline-block;
      }
      button {
        position: relative;
        display: grid;
        place-items: center;
        width: 58px;
        height: 58px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        cursor: pointer;
        background: var(--_accent);
        color: var(--_on-accent);
        box-shadow: var(--_shadow);
        transition:
          filter 0.15s,
          transform 0.15s;
      }
      button:hover {
        filter: brightness(1.08);
      }
      button:active {
        transform: scale(0.96);
      }
      .icon {
        grid-area: 1 / 1;
        display: grid;
        transition:
          transform 0.2s,
          opacity 0.2s;
      }
      .icon svg {
        width: 26px;
        height: 26px;
      }
      .close,
      :host([open]) .chat {
        opacity: 0;
        transform: rotate(-90deg) scale(0.6);
      }
      :host([open]) .close {
        opacity: 1;
        transform: none;
      }
      chat-badge {
        position: absolute;
        top: -2px;
        right: -2px;
      }
      @media (prefers-reduced-motion: reduce) {
        .icon,
        button {
          transition: none;
        }
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) open = false;
  @property({ type: Number }) unread = 0;
  /** All texts. To change a few, spread `DEFAULT_STRINGS` first. */
  @property({ attribute: false }) strings: ChatStrings = DEFAULT_STRINGS;

  render() {
    // Same text as the badge, so the accessible name includes what is visible.
    const unread = this.unread > MAX_UNREAD ? `${MAX_UNREAD}+` : String(this.unread);
    const label = this.open
      ? this.strings.closeChat
      : this.unread
        ? this.strings.openChatUnread(this.unread, unread)
        : this.strings.openChat;
    return html`
      <button part="button" type="button" aria-label=${label} aria-expanded=${String(this.open)} @click=${this.toggle}>
        <span class="icon chat">${chatIcon}</span>
        <span class="icon close">${closeIcon}</span>
        <chat-badge aria-hidden="true" .max=${MAX_UNREAD} .count=${this.open ? 0 : this.unread}></chat-badge>
      </button>
    `;
  }

  private toggle() {
    this.open = !this.open;
    this.dispatchEvent(
      new CustomEvent('chat-toggle', { detail: { open: this.open }, bubbles: true, composed: true }),
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-launcher': ChatLauncher;
  }
}
