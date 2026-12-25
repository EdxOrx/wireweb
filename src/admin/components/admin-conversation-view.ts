import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { base } from '../../components/shared/theme.js';
import type { InboxConversation } from '../types.js';
import '../../components/chat-thread.js';
import '../../components/chat-composer.js';
import '../../components/chat-typing-indicator.js';
import './admin-conversation-header.js';

/**
 * The open conversation: header, message thread with day dividers, the
 * visitor's typing indicator and the reply box. Shows an empty state when
 * no conversation is selected.
 *
 * Bubbles `chat-send` and `chat-typing` from the composer, and the header's
 * `admin-back` / `admin-mark-unread`.
 */
@customElement('admin-conversation-view')
export class AdminConversationView extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr) auto auto;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
        min-height: 0;
        background: var(--_bg);
      }
      chat-thread {
        padding: 20px max(20px, env(safe-area-inset-right, 0px)) 20px 20px;
      }
      chat-typing-indicator {
        padding: 0 20px 10px;
      }
      chat-composer {
        padding: 12px max(20px, env(safe-area-inset-right, 0px)) 16px 20px;
      }
      .empty {
        grid-row: 1 / -1;
        display: grid;
        place-items: center;
        padding: 24px;
        color: var(--_ink-soft);
        text-align: center;
      }
      .empty strong {
        display: block;
        margin-bottom: 4px;
        color: var(--_ink);
        font-family: var(--_font-display);
        font-size: 20px;
      }
      @media (max-width: 760px) {
        chat-thread,
        chat-composer {
          padding-inline: max(16px, env(safe-area-inset-left, 0px)) max(16px, env(safe-area-inset-right, 0px));
        }
      }
    `,
  ];

  @property({ attribute: false }) conversation: InboxConversation | null = null;
  /** The agent's user id; their messages render on the right. */
  @property({ attribute: 'me-id' }) meId = '';

  /** Moves focus to the reply box. */
  focusComposer() {
    this.renderRoot.querySelector<HTMLElement>('chat-composer')?.focus();
  }

  /** Moves focus to the visitor's name in the header. */
  async focusHeading() {
    await this.updateComplete;
    const header = this.renderRoot.querySelector('admin-conversation-header');
    await header?.updateComplete;
    header?.focusHeading();
  }

  render() {
    const c = this.conversation;
    if (!c) {
      return html`<div class="empty">
        <div><strong>Select a chat</strong>Pick a conversation on the left to read it and reply.</div>
      </div>`;
    }
    // Keyed so the thread (scroll, animations) and the draft reset per conversation.
    return keyed(
      c.id,
      html`
        <admin-conversation-header
          name=${c.name}
          email=${c.email}
          phone=${c.phone}
          color=${c.color}
          .online=${c.online}
        ></admin-conversation-header>
        <chat-thread
          day-dividers
          .messages=${c.messages}
          current-user-id=${this.meId}
          empty-text="No messages yet."
          label=${`Conversation with ${c.name}`}
        ></chat-thread>
        <div>${c.typing ? html`<chat-typing-indicator name=${c.name.split(' ')[0]}></chat-typing-indicator>` : ''}</div>
        <chat-composer
          label=${`Reply to ${c.name}`}
          placeholder="Write a reply… (Enter to send, Shift+Enter for a new line)"
        ></chat-composer>
      `,
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-conversation-view': AdminConversationView;
  }
}
