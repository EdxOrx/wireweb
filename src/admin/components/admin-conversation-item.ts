import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from '../../components/shared/theme.js';
import { formatRelative } from '../../components/shared/utils.js';
import '../../components/chat-avatar.js';

/**
 * One row of the conversation list: unread dot, avatar, name, time and a
 * one-line preview. It renders a button; listen for `click`.
 */
@customElement('admin-conversation-item')
export class AdminConversationItem extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: block;
      }
      button {
        display: grid;
        grid-template-columns: 10px 40px minmax(0, 1fr);
        gap: 10px;
        align-items: center;
        width: 100%;
        padding: 10px 10px 10px 6px;
        border: 0;
        border-radius: 10px;
        background: transparent;
        text-align: left;
        cursor: pointer;
      }
      button:hover {
        background: var(--_surface-2);
      }
      :host([active]) button {
        background: var(--_accent-ring);
      }
      .dot {
        justify-self: center;
        width: 8px;
        height: 8px;
        border-radius: 50%;
      }
      :host([unread]) .dot {
        background: var(--_unread);
      }
      .body {
        display: grid;
        gap: 2px;
        min-width: 0;
      }
      .row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 8px;
      }
      .name,
      .preview {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .name {
        font-weight: 500;
      }
      :host([unread]) .name {
        font-weight: 700;
      }
      .time {
        flex: none;
        font-family: var(--_font-mono);
        font-size: 11px;
        color: var(--_ink-soft);
        font-variant-numeric: tabular-nums;
      }
      :host([unread]) .time {
        color: var(--_unread);
      }
      .preview {
        font-size: 13px;
        color: var(--_ink-soft);
      }
      :host([unread]) .preview {
        color: var(--_ink);
      }
      .typing {
        color: var(--_accent-ink);
        font-style: italic;
      }
      /* The softer colors don't have enough contrast on the selected row. */
      :host([active]) .time,
      :host([active]) .preview {
        color: var(--_ink);
      }
    `,
  ];

  /** Id of the conversation, to find its row in the list. */
  @property({ attribute: false }) conversationId = '';
  @property() name = '';
  @property() preview = '';
  /** Epoch ms of the last activity. */
  @property({ type: Number }) time = 0;
  @property() color = '';
  @property({ type: Boolean, reflect: true }) unread = false;
  @property({ type: Boolean, reflect: true }) active = false;
  /** Shows "typing…" instead of the preview. */
  @property({ type: Boolean }) typing = false;

  render() {
    return html`<button type="button" aria-current=${this.active ? 'true' : 'false'}>
      <span class="dot" aria-hidden="true"></span>
      <chat-avatar aria-hidden="true" size="lg" name=${this.name} color=${this.color}></chat-avatar>
      <span class="body">
        <span class="row">
          <span class="name">${this.name}${this.unread ? html`<span class="sr"> (unread)</span>` : ''}</span>
          ${this.time ? html`<span class="time">${formatRelative(this.time)}</span>` : ''}
        </span>
        ${this.typing
          ? html`<span class="preview typing">typing…</span>`
          : html`<span class="preview">${this.preview}</span>`}
      </span>
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-conversation-item': AdminConversationItem;
  }
}
