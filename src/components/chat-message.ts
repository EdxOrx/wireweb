import { LitElement, html, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, type ChatStrings } from './shared/strings.js';
import { formatTime } from './shared/utils.js';
import type { MessageStatus } from './shared/types.js';
import './chat-avatar.js';

/**
 * One message row: avatar, author, bubble and time. `mine` puts it on the
 * right in the brand color.
 *
 * @csspart bubble
 */
@customElement('chat-message')
export class ChatMessage extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        gap: 8px;
        align-items: flex-end;
        min-width: 0;
      }
      :host([mine]) {
        flex-direction: row-reverse;
      }
      .body {
        display: grid;
        gap: 2px;
        max-width: 80%;
        min-width: 0;
      }
      :host([mine]) .body {
        justify-items: end;
      }
      .author {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--_ink-soft);
      }
      .tag {
        margin-left: 5px;
        padding: 0 4px;
        border: 1px solid var(--_line);
        border-radius: 4px;
        font-size: 9.5px;
        font-weight: 500;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }
      .bubble {
        padding: 8px 12px;
        border-radius: 15px 15px 15px 4px;
        background: var(--_surface);
        border: 1px solid var(--_line);
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
      :host([mine]) .bubble {
        background: var(--_accent);
        color: var(--_on-accent);
        border-color: transparent;
        border-radius: 15px 15px 4px 15px;
      }
      .meta {
        font-family: var(--_font-mono);
        font-size: 10.5px;
        color: var(--_ink-soft);
        font-variant-numeric: tabular-nums;
      }
      .failed {
        color: var(--_danger);
      }
      @keyframes rise {
        from {
          transform: translateY(6px);
          opacity: 0.4;
        }
      }
      @media (prefers-reduced-motion: no-preference) {
        :host([entering]) {
          animation: rise 0.18s ease-out;
        }
      }
    `,
  ];

  @property() author = '';
  @property() text = '';
  /** Epoch milliseconds. 0 hides the time. */
  @property({ type: Number }) timestamp = 0;
  /** Shown after the time on your own messages. */
  @property() status: MessageStatus | '' = '';
  @property() tag = '';
  @property({ type: Boolean, reflect: true }) mine = false;
  /** Plays the entrance animation; set for messages that arrive live. */
  @property({ type: Boolean, reflect: true }) entering = false;
  /** Language for dates and times, e.g. `es-ES`. Empty follows the browser. */
  @property() locale = '';
  /** All texts. To change a few, spread `DEFAULT_STRINGS` first. */
  @property({ attribute: false }) strings: ChatStrings = DEFAULT_STRINGS;

  render() {
    const time = this.timestamp ? formatTime(this.timestamp, this.locale) : '';
    const status = this.mine && this.status ? this.strings[this.status] : '';
    return html`
      <chat-avatar aria-hidden="true" .name=${this.author} ?accent=${this.mine}></chat-avatar>
      <div class="body">
        ${this.mine
          ? html`<span class="sr">${this.strings.you}</span>`
          : html`<div class="author">
              ${this.author}${this.tag ? html`<span class="tag">${this.tag}</span>` : nothing}
            </div>`}
        <div class="bubble" part="bubble">${this.text}</div>
        ${time || status
          ? html`<div class="meta">
              ${time}${time && status ? ' · ' : ''}${status
                ? html`<span class=${this.status === 'failed' ? 'failed' : ''}>${status}</span>`
                : nothing}
            </div>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-message': ChatMessage;
  }
}
