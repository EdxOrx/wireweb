import { LitElement, html, css, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { base } from '../../components/shared/theme.js';
import { signOutIcon } from '../../components/shared/icons.js';
import type { ChatTextField } from '../../components/chat-text-field.js';
import type { ConnectionState, InboxConversation } from '../types.js';
import '../../components/chat-avatar.js';
import '../../components/chat-button.js';
import '../../components/chat-tabs.js';
import '../../components/chat-text-field.js';
import type { AdminConversationItem } from './admin-conversation-item.js';
import './admin-conversation-item.js';

type Filter = 'all' | 'unread';

/**
 * Inbox sidebar: who is signed in, unread count, search, All/Unread tabs and
 * the conversations, most recent first. Search and filter are local UI state.
 *
 * @fires admin-select - `{ id }` when a conversation is picked.
 * @fires admin-sign-out
 */
@customElement('admin-conversation-list')
export class AdminConversationList extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
        background: var(--_surface);
      }
      .head {
        display: grid;
        gap: 12px;
        padding: 16px 16px 12px max(16px, env(safe-area-inset-left, 0px));
        border-bottom: 1px solid var(--_line);
      }
      .top,
      .me,
      .title {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .top {
        justify-content: space-between;
      }
      .me-name {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-weight: 600;
        font-size: 13px;
      }
      .title {
        align-items: baseline;
      }
      h1 {
        margin: 0;
        font-family: var(--_font-display);
        font-size: 22px;
        letter-spacing: -0.015em;
      }
      .count {
        color: var(--_unread);
        font-size: 12.5px;
        font-weight: 600;
      }
      .count.none {
        color: var(--_ink-soft);
      }
      .connection {
        margin-left: auto;
        color: var(--_warn);
        font-size: 12px;
        font-weight: 600;
      }
      ul {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        margin: 0;
        padding: 6px;
        list-style: none;
      }
      .empty {
        padding: 32px 16px;
        color: var(--_ink-soft);
        text-align: center;
      }
    `,
  ];

  @property({ attribute: false }) conversations: InboxConversation[] = [];
  @property({ attribute: 'active-id' }) activeId = '';
  @property({ attribute: 'me-id' }) meId = '';
  @property({ attribute: 'me-name' }) meName = '';
  /** Shows "Reconnecting…" unless connected. */
  @property() connection: ConnectionState | '' = '';

  @state() private filter: Filter = 'all';
  @state() private query = '';

  /** Moves focus to a conversation, or to the heading if it isn't in the list. */
  async focusConversation(id = '') {
    await this.updateComplete;
    const items = [...this.renderRoot.querySelectorAll<AdminConversationItem>('admin-conversation-item')];
    const item = items.find((i) => i.conversationId === id);
    await item?.updateComplete;
    (item ?? this.renderRoot.querySelector<HTMLElement>('h1'))?.focus();
  }

  render() {
    const unread = this.conversations.filter((c) => c.unread).length;
    const q = this.query.trim().toLowerCase();
    const visible = this.conversations
      .filter((c) => this.filter === 'all' || c.unread)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.messages.some((m) => m.text.toLowerCase().includes(q)),
      );

    return html`
      <div class="head">
        <div class="top">
          <div class="me">
            <chat-avatar accent name=${this.meName} aria-hidden="true"></chat-avatar>
            <span class="me-name">${this.meName}</span>
          </div>
          <chat-button variant="outline" @click=${() => this.emit('admin-sign-out')}>${signOutIcon} Sign out</chat-button>
        </div>
        <div class="title">
          <h1 tabindex="-1">Chats</h1>
          <span class="count ${unread ? '' : 'none'}">${unread ? `${unread} unread` : 'All caught up'}</span>
          ${this.connection && this.connection !== 'connected'
            ? html`<span class="connection" role="status">Reconnecting…</span>`
            : nothing}
        </div>
        <chat-text-field
          type="search"
          label="Search chats"
          hide-label
          placeholder="Search by name or message"
          .value=${this.query}
          @input=${(e: Event) => (this.query = (e.target as ChatTextField).value)}
        ></chat-text-field>
        <chat-tabs
          label="Filter chats"
          .tabs=${[
            { value: 'all', label: 'All' },
            { value: 'unread', label: 'Unread', count: unread },
          ]}
          value=${this.filter}
          @chat-tab-change=${(e: CustomEvent<{ value: Filter }>) => (this.filter = e.detail.value)}
        ></chat-tabs>
      </div>
      <span class="sr" role="status">${this.resultText(q, visible.length)}</span>
      <ul aria-label="Conversations">
        ${visible.length
          ? repeat(
              visible,
              (c) => c.id,
              (c) => html`<li>
                <admin-conversation-item
                  .conversationId=${c.id}
                  name=${c.name}
                  color=${c.color}
                  .preview=${this.preview(c)}
                  .time=${c.updatedAt}
                  ?unread=${c.unread}
                  ?active=${c.id === this.activeId}
                  ?typing=${c.typing}
                  @click=${() => this.emit('admin-select', { id: c.id })}
                ></admin-conversation-item>
              </li>`,
            )
          : html`<li class="empty">${this.emptyText(q)}</li>`}
      </ul>
    `;
  }

  private preview(c: InboxConversation) {
    const last = c.messages.at(-1);
    if (!last) return c.email || 'New chat';
    return (last.authorId === this.meId ? 'You: ' : '') + last.text;
  }

  /** Search and filter results for screen readers. Empty while showing everything. */
  private resultText(q: string, count: number) {
    if (!count) return this.emptyText(q);
    if (!q) return '';
    return count === 1 ? '1 chat matches your search.' : `${count} chats match your search.`;
  }

  private emptyText(q: string) {
    if (q) return 'No chats match your search.';
    if (this.filter === 'unread') return 'No unread chats.';
    return 'Waiting for chats to start…';
  }

  private emit(type: string, detail?: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-conversation-list': AdminConversationList;
  }
}
