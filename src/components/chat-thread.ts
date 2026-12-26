import { LitElement, html, css, nothing, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, type ChatStrings } from './shared/strings.js';
import type { ChatMessageData } from './shared/types.js';
import { formatDay, sameDay } from './shared/utils.js';
import './chat-message.js';
import './chat-notice.js';

/**
 * Scrollable message list. Messages from `currentUserId` render as "mine".
 * Keeps the view pinned to the newest message unless the user has scrolled
 * up to read older ones.
 */
@customElement('chat-thread')
export class ChatThread extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 16px 14px;
        background: var(--_bg);
      }
      :host(:focus-visible) {
        outline: 2px solid var(--_accent-ink);
        outline-offset: -2px;
      }
      .day {
        align-self: center;
        margin: 6px 0 2px;
        color: var(--_ink-soft);
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }
      .empty {
        margin: auto;
        color: var(--_ink-soft);
        font-size: 13px;
      }
    `,
  ];

  @property({ attribute: false }) messages: ChatMessageData[] = [];
  @property({ attribute: 'current-user-id' }) currentUserId = '';
  /** Optional system note shown above the messages. */
  @property() notice = '';
  /** Shown when there are no messages. */
  @property({ attribute: 'empty-text' }) emptyText = '';
  /** Shows "Today", "Yesterday"… between messages from different days. */
  @property({ attribute: 'day-dividers', type: Boolean }) dayDividers = false;
  /** Accessible name of the message log. */
  @property() label = 'Messages';
  /** Language for dates and times, e.g. `es-ES`. Empty follows the browser. */
  @property() locale = '';
  /** All texts. To change a few, spread `DEFAULT_STRINGS` first. */
  @property({ attribute: false }) strings: ChatStrings = DEFAULT_STRINGS;

  private internals = this.attachInternals();
  private initialIds: Set<string> | null = null;
  private wasAtBottom = true;
  private lastId?: string;

  connectedCallback() {
    super.connectedCallback();
    // Lets the keyboard scroll it; not every browser makes scrollable areas focusable.
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
  }

  willUpdate(changed: PropertyValues<this>) {
    this.internals.role = 'log';
    this.internals.ariaLive = 'polite';
    this.internals.ariaLabel = this.label;
    // Messages present on first render appear without animation.
    if (!this.initialIds) this.initialIds = new Set(this.messages.map((m) => m.id));
    if (changed.has('messages')) {
      this.wasAtBottom = this.scrollHeight - this.scrollTop - this.clientHeight < 40;
    }
  }

  render() {
    return html`
      ${this.notice ? html`<chat-notice>${this.notice}</chat-notice>` : nothing}
      ${this.messages.length === 0 && this.emptyText
        ? html`<p class="empty">${this.emptyText}</p>`
        : nothing}
      ${repeat(
        this.messages,
        (m) => m.id,
        (m, i) => html`${this.dayDividers && (i === 0 || !sameDay(this.messages[i - 1].ts, m.ts))
            ? html`<div class="day">${formatDay(m.ts, this.strings, this.locale)}</div>`
            : nothing}<chat-message
          .author=${m.author}
          .text=${m.text}
          .timestamp=${m.ts}
          .status=${m.status ?? ''}
          .tag=${m.tag ?? ''}
          .locale=${this.locale}
          .strings=${this.strings}
          ?mine=${m.authorId === this.currentUserId}
          ?entering=${!this.initialIds!.has(m.id)}
        ></chat-message>`,
      )}
    `;
  }

  updated(changed: PropertyValues<this>) {
    if (!changed.has('messages')) return;
    const last = this.messages.at(-1);
    // Follow the user's own new message, but not status changes ("sent",
    // "seen") of their last one, which would undo scrolling up.
    const sentNew = !!last && last.id !== this.lastId && last.authorId === this.currentUserId;
    this.lastId = last?.id;
    if (this.wasAtBottom || sentNew) this.scrollToEnd();
  }

  /** Scrolls to the newest message once child messages have rendered. */
  scrollToEnd() {
    requestAnimationFrame(() => {
      this.scrollTop = this.scrollHeight;
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-thread': ChatThread;
  }
}
