import { LitElement, html, css, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { DEFAULT_STRINGS, resolveStrings, type ChatStrings } from './shared/strings.js';
import { chevronDownIcon, userIcon } from './shared/icons.js';
import { uid } from './shared/utils.js';
import { syncBrandColors } from './shared/brand.js';
import type { ChatMessageData, ChatUser, PresenceStatus, RegisterValues } from './shared/types.js';
import type { ChatLauncher } from './chat-launcher.js';
import type { FieldText } from './chat-register-form.js';
import type { ChatThread } from './chat-thread.js';
import './chat-button.js';
import './chat-composer.js';
import './chat-header.js';
import './chat-launcher.js';
import './chat-panel.js';
import './chat-register-form.js';
import './chat-thread.js';
import './chat-typing-indicator.js';

const NO_VALUES: Partial<RegisterValues> = {};

/**
 * Floating chat: launcher button plus a panel that asks for the visitor's
 * details, then shows the conversation.
 *
 * The widget only manages UI state. Connect it to your backend through events
 * and methods:
 *   - listen to `chat-send`, deliver the message, then call
 *     `updateMessage(id, { status: 'sent' })` (or 'failed');
 *   - call `addMessage(message)` for messages that arrive from agents.
 *
 * @fires chat-send - The new `ChatMessageData` (status 'sending') the user just sent.
 * @fires chat-register - The `ChatUser` after registration (after `registerHandler` resolves, if set).
 * @fires chat-typing - `{ typing }` while the visitor types (from the composer).
 * @fires chat-open-change - `{ open }` when the user opens or closes the panel.
 * @csspart panel
 * @csspart launcher
 */
@customElement('chat-widget')
export class ChatWidget extends LitElement {
  static styles = [
    base,
    css`
      :host {
        all: initial;
        --_inset: 20px;
        color-scheme: light dark;
        font-family: var(--_font-body);
        font-size: 14px;
        line-height: 1.5;
        color: var(--_ink);
        -webkit-font-smoothing: antialiased;
      }
      :host([theme='light']) {
        color-scheme: light;
      }
      :host([theme='dark']) {
        color-scheme: dark;
      }
      chat-launcher,
      chat-panel {
        position: fixed;
        z-index: 2147483000;
        left: var(--_inset);
      }
      chat-launcher {
        bottom: calc(var(--_inset) + env(safe-area-inset-bottom, 0px));
      }
      chat-panel {
        bottom: calc(var(--_inset) + 72px + env(safe-area-inset-bottom, 0px));
      }
      :host([position='right']) chat-launcher,
      :host([position='right']) chat-panel {
        left: auto;
        right: var(--_inset);
      }
      :host([position='right']) chat-panel {
        --chat-panel-origin: bottom right;
      }
      .chat {
        display: grid;
        grid-template-rows: minmax(0, 1fr) auto auto;
        grid-template-columns: minmax(0, 1fr);
      }
      .typing {
        background: var(--_bg);
      }
      chat-typing-indicator {
        padding: 0 14px 10px;
      }
      @media (max-width: 480px) {
        :host {
          --_inset: 12px;
        }
        chat-panel {
          left: var(--_inset);
          right: var(--_inset);
          --chat-panel-width: auto;
          --chat-panel-height: calc(
            100dvh - 110px - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px)
          );
        }
      }
      /* Little height (400% zoom, landscape phones): the panel takes all of it. */
      @media (max-height: 480px) {
        :host {
          --_inset: 8px;
        }
        chat-launcher[open] {
          display: none;
        }
        chat-panel {
          bottom: calc(var(--_inset) + env(safe-area-inset-bottom, 0px));
          --chat-panel-height: calc(
            100dvh - 2 * var(--_inset) - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px)
          );
        }
      }
    `,
  ];

  /** `auto` follows the OS setting. */
  @property({ reflect: true }) theme: 'auto' | 'light' | 'dark' = 'auto';
  @property({ reflect: true }) position: 'left' | 'right' = 'left';
  @property({ type: Boolean, reflect: true }) open = false;

  /** Brand color for light mode. Same as setting `--chat-primary`. */
  @property() primary = '';
  /** Brand color for dark mode. Same as setting `--chat-primary-dark`. */
  @property({ attribute: 'primary-dark' }) primaryDark = '';
  /** Text color on the brand color (light mode). Derived automatically if empty. */
  @property({ attribute: 'on-primary' }) onPrimary = '';
  /** Text color on the brand color (dark mode). Derived automatically if empty. */
  @property({ attribute: 'on-primary-dark' }) onPrimaryDark = '';

  /**
   * Texts to change or translate, e.g. `{ send: 'Enviar' }`. The ones you leave
   * out stay in English. `heading`, `subtitle`, `placeholder`, `labels` and
   * `placeholders` win over the same texts here.
   */
  @property({ attribute: false }) strings: Partial<ChatStrings> = {};
  /** Language for times, e.g. `es-ES`. Empty follows the visitor's browser. */
  @property() locale = '';

  /** Defaults to `strings.heading`. */
  @property() heading?: string;
  /** Defaults to `strings.subtitle`. Empty hides it. */
  @property() subtitle?: string;
  @property() status: PresenceStatus | '' = 'online';
  /** Logo letter in the header. Defaults to the first letter of `heading`. */
  @property() mark = '';
  /** System note at the top of the thread. */
  @property() notice = '';
  /** Text in the empty message box. Defaults to `strings.placeholder`. */
  @property() placeholder?: string;
  /** Go straight to the chat without asking for name, email and phone. */
  @property({ attribute: 'skip-registration', type: Boolean }) skipRegistration = false;
  /** Registration placeholder overrides, e.g. `{ name: 'Jane Smith' }`. As an attribute, pass JSON. */
  @property({ type: Object }) placeholders: FieldText = {};
  /** Registration label overrides, e.g. `{ phone: 'Mobile' }`. As an attribute, pass JSON. */
  @property({ type: Object }) labels: FieldText = {};

  /**
   * Optional async registration, e.g. to create the chat session on your
   * server. Resolve with the user (its `id` identifies the visitor's messages)
   * or throw: the error message is shown on the form.
   */
  @property({ attribute: false }) registerHandler?: (values: RegisterValues) => Promise<ChatUser>;
  /** Who is typing on the other side, e.g. "Ana". Empty hides the indicator. */
  @property() typing = '';

  /** The registered visitor. Set it to restore a previous session. */
  @property({ attribute: false }) user: ChatUser | null = null;
  @property({ attribute: false }) messages: ChatMessageData[] = [];

  /** `strings` with the defaults filled in. */
  private texts: ChatStrings = DEFAULT_STRINGS;

  @state() private editing = false;
  @state() private registering = false;
  @state() private registerError = '';
  @state() private unread = 0;
  /** Tells screen readers about messages that arrive while the panel is closed. */
  @state() private announcement = '';

  @query('chat-launcher') private launcher!: ChatLauncher;
  @query('chat-thread') private thread?: ChatThread;

  constructor() {
    super();
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open) {
        this.minimize();
      }
    });
  }

  private get view(): 'register' | 'chat' {
    return this.editing || !this.user ? 'register' : 'chat';
  }

  willUpdate(changed: PropertyValues<this>) {
    syncBrandColors(this, changed);
    if (changed.has('strings')) this.texts = resolveStrings(this.strings);
    if (this.skipRegistration && !this.user) {
      this.user = { id: uid(), name: 'You', email: '', phone: '' };
    }
    if (changed.has('open') && this.open) {
      this.unread = 0;
      this.announcement = '';
    }
  }

  render() {
    const chatting = this.view === 'chat';
    const t = this.texts;
    const heading = this.heading ?? t.heading;
    return html`
      <chat-panel part="panel" label=${heading} ?hidden=${!this.open}>
        <chat-header
          slot="header"
          heading=${heading}
          subtitle=${this.subtitle ?? t.subtitle}
          status=${this.status}
          mark=${this.mark}
          .strings=${t}
        >
          ${chatting && !this.skipRegistration
            ? html`<chat-button
                slot="actions"
                variant="ghost"
                square
                label=${t.editDetails}
                @click=${this.editDetails}
                >${userIcon}</chat-button
              >`
            : nothing}
          <chat-button slot="actions" variant="ghost" square label=${t.minimizeChat} @click=${this.minimize}
            >${chevronDownIcon}</chat-button
          >
        </chat-header>
        ${chatting
          ? html`<div class="chat">
              <chat-thread
                .messages=${this.messages}
                current-user-id=${this.user!.id}
                notice=${this.notice}
                label=${t.messages}
                .locale=${this.locale}
                .strings=${t}
              ></chat-thread>
              <div class="typing">
                ${this.typing
                  ? html`<chat-typing-indicator name=${this.typing} .strings=${t}></chat-typing-indicator>`
                  : nothing}
              </div>
              <chat-composer
                placeholder=${this.placeholder ?? t.placeholder}
                label=${t.message}
                send-label=${t.send}
                @chat-send=${this.onSend}
              ></chat-composer>
            </div>`
          : html`<chat-register-form
              heading=${t.registerHeading}
              lede=${t.registerLede}
              submit-label=${t.registerSubmit}
              busy-label=${t.registerBusy}
              .strings=${t}
              .values=${this.user ?? NO_VALUES}
              .placeholders=${this.placeholders}
              .labels=${this.labels}
              ?busy=${this.registering}
              error=${this.registerError}
              @chat-register=${this.onRegister}
            ></chat-register-form>`}
      </chat-panel>
      <chat-launcher
        part="launcher"
        ?open=${this.open}
        .unread=${this.unread}
        .strings=${t}
        @chat-toggle=${this.onToggle}
      ></chat-launcher>
      <span class="sr" role="status">${this.announcement}</span>
    `;
  }

  /** Opens the panel and moves focus into it. */
  show() {
    this.setOpen(true);
  }

  /** Closes the panel. */
  hide() {
    this.setOpen(false);
  }

  /** Appends a message, e.g. a reply from an agent. Counts as unread while closed. */
  addMessage(message: ChatMessageData) {
    this.messages = [...this.messages, message];
    if (this.open || message.authorId === this.user?.id) return;
    this.unread++;
    // The count also makes each text different, so repeated ones are announced.
    this.announcement = this.texts.newMessage(message.author, this.unread);
  }

  /** Patches a message by id, e.g. `{ status: 'sent' }`. */
  updateMessage(id: string, patch: Partial<ChatMessageData>) {
    this.messages = this.messages.map((m) => (m.id === id ? { ...m, ...patch } : m));
  }

  private setOpen(open: boolean) {
    if (open === this.open) return;
    this.open = open;
    this.emit('chat-open-change', { open });
    if (open) this.focusView();
  }

  private async focusView() {
    await this.updateComplete;
    // The panel just became visible; wait a frame so it can take focus.
    requestAnimationFrame(() => {
      const target = this.renderRoot.querySelector<HTMLElement>('chat-composer, chat-register-form');
      target?.focus();
      this.thread?.scrollToEnd();
    });
  }

  private onToggle(e: CustomEvent<{ open: boolean }>) {
    e.stopPropagation();
    this.setOpen(e.detail.open);
  }

  private async minimize() {
    this.setOpen(false);
    // On short screens the launcher is hidden until the panel closes.
    await this.updateComplete;
    this.launcher.focus();
  }

  private editDetails() {
    this.editing = true;
    this.focusView();
  }

  private async onRegister(e: CustomEvent<RegisterValues>) {
    e.stopPropagation();
    const sameUser = this.user?.email === e.detail.email;
    let user: ChatUser = { id: sameUser ? this.user!.id : uid(), ...e.detail };
    if (this.registerHandler) {
      this.registering = true;
      this.registerError = '';
      try {
        user = await this.registerHandler(e.detail);
      } catch (err) {
        this.registerError = err instanceof Error ? err.message : this.texts.registerFailed;
        return;
      } finally {
        this.registering = false;
      }
    }
    this.user = user;
    this.editing = false;
    this.emit('chat-register', this.user);
    this.focusView();
  }

  private onSend(e: CustomEvent<{ text: string }>) {
    e.stopPropagation();
    const user = this.user!;
    const message: ChatMessageData = {
      id: uid(),
      authorId: user.id,
      author: user.name,
      text: e.detail.text,
      ts: Date.now(),
      status: 'sending',
    };
    this.messages = [...this.messages, message];
    this.emit('chat-send', message);
  }

  private emit<T>(type: string, detail: T) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-widget': ChatWidget;
  }
}
