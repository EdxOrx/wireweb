import { LitElement, html, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from '../../components/shared/theme.js';
import { chevronLeftIcon, unreadIcon } from '../../components/shared/icons.js';
import '../../components/chat-avatar.js';
import '../../components/chat-button.js';

/**
 * Header of an open conversation: visitor, contact details, presence and a
 * "Mark unread" action. The back button only shows on narrow screens, where
 * the list and the conversation are separate views.
 *
 * @fires admin-back
 * @fires admin-mark-unread
 */
@customElement('admin-conversation-header')
export class AdminConversationHeader extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 64px;
        padding: 12px max(20px, env(safe-area-inset-right, 0px)) 12px 20px;
        border-bottom: 1px solid var(--_line);
        background: var(--_surface);
      }
      .back {
        display: none;
      }
      .who {
        flex: 1;
        min-width: 0;
      }
      .name {
        margin: 0;
        font-weight: 700;
        font-size: 15px;
      }
      .meta {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        color: var(--_ink-soft);
        font-size: 12.5px;
      }
      .pill {
        padding: 3px 9px;
        border-radius: 999px;
        background: var(--_accent-ring);
        color: var(--_ink);
        font-size: 11.5px;
        font-weight: 600;
        white-space: nowrap;
      }
      .pill.offline {
        background: var(--_surface-2);
        color: var(--_ink-soft);
      }
      .unread-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--_unread);
      }
      .mark-icon {
        display: none;
      }
      @media (max-width: 760px) {
        :host {
          padding-inline: max(16px, env(safe-area-inset-left, 0px)) max(16px, env(safe-area-inset-right, 0px));
        }
        .back {
          display: inline-flex;
          --chat-button-size: 32px;
        }
        .mark {
          min-width: 32px;
          min-height: 32px;
        }
        .mark-icon {
          display: grid;
        }
        .mark-icon svg {
          width: 18px;
          height: 18px;
        }
        .unread-dot,
        .mark-label {
          display: none;
        }
      }
    `,
  ];

  @property() name = '';
  @property() email = '';
  @property() phone = '';
  @property() color = '';
  /** Presence; leave undefined when it isn't available. */
  @property({ type: Boolean }) online?: boolean;

  /** Moves focus to the visitor's name, so screen readers start at the top of the conversation. */
  focusHeading() {
    this.renderRoot.querySelector<HTMLElement>('.name')?.focus();
  }

  render() {
    const meta = [this.email, this.phone].filter(Boolean).join(' · ');
    return html`
      <chat-button class="back" variant="outline" square label="Back to chats" @click=${() => this.emit('admin-back')}
        >${chevronLeftIcon}</chat-button
      >
      <chat-avatar aria-hidden="true" size="lg" name=${this.name} color=${this.color}></chat-avatar>
      <div class="who">
        <h2 class="name" tabindex="-1">${this.name}</h2>
        ${meta ? html`<div class="meta">${meta}</div>` : nothing}
      </div>
      ${this.online === undefined
        ? nothing
        : html`<span class="pill ${this.online ? '' : 'offline'}">${this.online ? 'Online' : 'Offline'}</span>`}
      <chat-button class="mark" variant="outline" label="Mark unread" @click=${() => this.emit('admin-mark-unread')}>
        <span class="mark-icon">${unreadIcon}</span><span class="unread-dot" aria-hidden="true"></span><span class="mark-label">Mark unread</span>
      </chat-button>
    `;
  }

  private emit(type: string) {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-conversation-header': AdminConversationHeader;
  }
}
