import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { base } from '../../components/shared/theme.js';
import { syncBrandColors } from '../../components/shared/brand.js';
import { InboxController } from '../inbox-controller.js';
import type { AdminCredentials, AdminTransport } from '../types.js';
import type { ChatToast } from '../../components/chat-toast.js';
import type { AdminConversationList } from './admin-conversation-list.js';
import type { AdminLogin } from './admin-login.js';
import type { AdminConversationView } from './admin-conversation-view.js';
import '../../components/chat-toast.js';
import './admin-login.js';
import './admin-conversation-list.js';
import './admin-conversation-view.js';

/**
 * The complete agent inbox: sign-in, then conversation list and open
 * conversation side by side (one at a time on phones).
 *
 * Give it a transport and it does the rest:
 *   app.transport = new MyBackendTransport(); // implements AdminTransport
 *
 * Several inboxes on one site (e.g. one per backend) each need their own
 * `storage-key`, so they don't share remembered visitors and sessions.
 *
 * Supports the same theming as `chat-widget`: `theme`, `primary`,
 * `primary-dark`, `on-primary`, `on-primary-dark` and the --chat-* properties.
 *
 * @slot login-hint - Note under the sign-in button.
 * @fires admin-unread-change - `{ count }` when the number of unread chats changes.
 */
@customElement('admin-app')
export class AdminApp extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: block;
        height: 100%;
        color-scheme: light dark;
        background: var(--_bg);
        color: var(--_ink);
        font-family: var(--_font-body);
        font-size: 14px;
        line-height: 1.45;
        -webkit-font-smoothing: antialiased;
      }
      :host([theme='light']) {
        color-scheme: light;
      }
      :host([theme='dark']) {
        color-scheme: dark;
      }
      .inbox {
        display: grid;
        grid-template-columns: 340px minmax(0, 1fr);
        height: 100%;
      }
      admin-conversation-list {
        border-right: 1px solid var(--_line);
      }
      @media (max-width: 760px) {
        .inbox {
          grid-template-columns: minmax(0, 1fr);
        }
        admin-conversation-list {
          border-right: 0;
        }
        .inbox.show-thread admin-conversation-list,
        .inbox:not(.show-thread) admin-conversation-view {
          display: none;
        }
      }
    `,
  ];

  @property({ attribute: false }) transport?: AdminTransport;
  @property({ reflect: true }) theme: 'auto' | 'light' | 'dark' = 'auto';
  @property() brand = 'Chat Inbox';
  /** Prefix of the keys the inbox keeps in localStorage and sessionStorage. */
  @property({ attribute: 'storage-key' }) storageKey = 'chat-admin';
  @property() primary = '';
  @property({ attribute: 'primary-dark' }) primaryDark = '';
  @property({ attribute: 'on-primary' }) onPrimary = '';
  @property({ attribute: 'on-primary-dark' }) onPrimaryDark = '';

  /** Phones: whether the conversation (rather than the list) is showing. */
  @state() private showThread = false;

  @query('chat-toast') private toast?: ChatToast;
  @query('admin-login') private login?: AdminLogin;
  @query('admin-conversation-list') private list?: AdminConversationList;
  @query('admin-conversation-view') private view?: AdminConversationView;

  private unreadCount = 0;
  /** Which screen is rendered, to move focus along when it changes. */
  private screen?: 'login' | 'inbox';

  /** Inbox state and actions, e.g. for tests or custom UIs. */
  readonly inbox = new InboxController(this);

  constructor() {
    super();
    this.inbox.onNotify = (text) => this.toast?.show(text);
  }

  willUpdate(changed: PropertyValues<this>) {
    syncBrandColors(this, changed);
    // Before the transport, which restores the session stored under these keys.
    if (changed.has('storageKey')) this.inbox.storageKey = this.storageKey;
    if (changed.has('transport')) this.inbox.setTransport(this.transport);

    const screen = this.inbox.phase === 'ready' ? 'inbox' : 'login';
    // Replacing the screen removes the focused element. Only follow up if focus
    // was in here: restoring a session on page load must not steal it.
    if (this.screen && screen !== this.screen && this.matches(':focus-within')) void this.focusScreen();
    this.screen = screen;
  }

  private async focusScreen() {
    await this.updateComplete;
    if (this.screen === 'inbox') return this.list?.focusConversation();
    await this.login?.updateComplete;
    this.login?.focus();
  }

  updated() {
    const count = this.inbox.phase === 'ready' ? this.inbox.list.filter((c) => c.unread).length : 0;
    if (count === this.unreadCount) return;
    this.unreadCount = count;
    this.dispatchEvent(new CustomEvent('admin-unread-change', { detail: { count }, bubbles: true, composed: true }));
  }

  render() {
    return html`${this.inbox.phase === 'ready' ? this.renderInbox() : this.renderLogin()}<chat-toast></chat-toast>`;
  }

  private renderLogin() {
    const prefs = this.inbox.prefs;
    return html`<admin-login
      brand=${this.brand}
      name=${prefs.name}
      email=${prefs.email ?? ''}
      sign-in-with=${this.transport?.signInWith ?? 'key'}
      error=${this.inbox.error}
      ?busy=${this.inbox.phase === 'signing-in'}
      @admin-sign-in=${(e: CustomEvent<AdminCredentials>) => this.inbox.signIn(e.detail)}
      ><slot name="login-hint" slot="hint"></slot
    ></admin-login>`;
  }

  private renderInbox() {
    const active = this.inbox.active;
    return html`<div
      class="inbox ${this.showThread ? 'show-thread' : ''}"
      @admin-select=${(e: CustomEvent<{ id: string }>) => this.select(e.detail.id)}
      @admin-back=${this.back}
      @admin-mark-unread=${this.markUnread}
      @admin-sign-out=${this.signOut}
      @chat-send=${(e: CustomEvent<{ text: string }>) => this.inbox.send(e.detail.text)}
      @chat-typing=${(e: CustomEvent<{ typing: boolean }>) => this.inbox.setTyping(e.detail.typing)}
    >
      <admin-conversation-list
        .conversations=${this.inbox.list}
        active-id=${this.inbox.activeId ?? ''}
        me-id=${this.inbox.me.id}
        me-name=${this.inbox.me.name}
        connection=${this.inbox.connection ?? ''}
      ></admin-conversation-list>
      <admin-conversation-view .conversation=${active} me-id=${this.inbox.me.id}></admin-conversation-view>
    </div>`;
  }

  private async select(id: string) {
    this.showThread = true;
    // Move focus right away: the history can take a while, and on phones the
    // list with the focused row is already hidden.
    const loaded = this.inbox.select(id);
    await this.updateComplete;
    // On phones the keyboard would cover the conversation; let the agent read first.
    if (matchMedia('(min-width: 761px)').matches) {
      await this.view?.updateComplete;
      this.view?.focusComposer();
    } else {
      await this.view?.focusHeading();
    }
    await loaded;
  }

  private async back() {
    this.showThread = false;
    await this.updateComplete;
    await this.list?.focusConversation(this.inbox.activeId ?? '');
  }

  private async markUnread() {
    const active = this.inbox.active;
    if (!active) return;
    this.inbox.markUnread(active.id);
    this.showThread = false;
    this.toast?.show(`Marked ${active.name.split(' ')[0]}'s chat as unread`);
    await this.updateComplete;
    await this.list?.focusConversation(active.id);
  }

  private signOut() {
    this.inbox.signOut();
    this.showThread = false;
    this.toast?.show('Signed out');
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'admin-app': AdminApp;
  }
}
