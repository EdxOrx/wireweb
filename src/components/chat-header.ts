import { LitElement, html, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, type ChatStrings } from './shared/strings.js';
import type { PresenceStatus } from './shared/types.js';

/**
 * Brand-colored panel header with a logo mark, title, subtitle and actions.
 *
 * @slot logo - Replaces the letter mark, e.g. an <img>.
 * @slot actions - Header buttons (use `chat-button variant="ghost" square`).
 */
@customElement('chat-header')
export class ChatHeader extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 12px 12px 16px;
        background: var(--_accent);
        color: var(--_on-accent);
      }
      .mark,
      ::slotted([slot='logo']) {
        flex: none;
        width: 32px;
        height: 32px;
        border-radius: 9px;
        overflow: hidden;
      }
      .mark {
        display: grid;
        place-items: center;
        background: var(--_on-accent);
        color: var(--_accent);
        font-family: var(--_font-display);
        font-weight: 700;
        font-size: 17px;
        text-transform: lowercase;
      }
      .text {
        flex: 1;
        min-width: 0;
      }
      h2 {
        margin: 0;
        font-family: var(--_font-display);
        font-weight: 700;
        font-size: 16px;
        line-height: 1.2;
      }
      .sub {
        font-size: 12px;
        line-height: 1.35;
        /* Up to two lines, then an ellipsis. */
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
      }
      .dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        margin-right: 5px;
        vertical-align: 1px;
        border-radius: 50%;
        box-shadow: 0 0 0 1.5px var(--_on-accent);
      }
      .dot.online {
        background: var(--_success);
      }
      .dot.away {
        background: var(--_warn);
      }
      .dot.offline {
        background: var(--_ink-soft);
      }
      .actions {
        display: flex;
        gap: 2px;
        --chat-button-size: 34px;
        --_focus-ring: var(--_on-accent);
      }
    `,
  ];

  @property() heading = '';
  @property() subtitle = '';
  /** Presence dot and word ("Online") before the subtitle. Empty hides both. */
  @property() status: PresenceStatus | '' = '';
  /** Letter for the logo mark. Defaults to the first letter of `heading`. */
  @property() mark = '';
  /** All texts. To change a few, spread `DEFAULT_STRINGS` first. */
  @property({ attribute: false }) strings: ChatStrings = DEFAULT_STRINGS;

  render() {
    const mark = this.mark || this.heading.trim().charAt(0);
    return html`
      <slot name="logo"><div class="mark" aria-hidden="true">${mark}</div></slot>
      <div class="text">
        <h2>${this.heading}</h2>
        ${this.subtitle || this.status
          ? html`<div class="sub">
              ${this.status
                ? html`<span class="dot ${this.status}" aria-hidden="true"></span>${this.strings[this.status]}${this.subtitle ? ' · ' : ''}`
                : nothing}${this.subtitle}
            </div>`
          : nothing}
      </div>
      <div class="actions"><slot name="actions"></slot></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-header': ChatHeader;
  }
}
