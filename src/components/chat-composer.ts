import { LitElement, html, css } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { base } from './shared/theme.js';
import { sendIcon } from './shared/icons.js';
import './chat-button.js';

const MAX_HEIGHT = 110;
const TYPING_IDLE_MS = 3000;
const supportsFieldSizing = globalThis.CSS?.supports?.('field-sizing', 'content') ?? false;

/**
 * Message input with send button. Enter sends, Shift+Enter adds a new line.
 *
 * @fires chat-send - `{ text }` when the user sends a non-empty message.
 * @fires chat-typing - `{ typing }` when the user starts typing, repeated every
 *   3s while they keep typing (receivers expire a "typing" that isn't
 *   refreshed), and `false` after 3s idle, on send, when the text is cleared,
 *   or on removal (then dispatched from its former parent or shadow root).
 * @csspart textarea
 */
@customElement('chat-composer')
export class ChatComposer extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  static styles = [
    base,
    css`
      :host {
        display: flex;
        gap: 8px;
        align-items: flex-end;
        padding: 10px 12px;
        border-top: 1px solid var(--_line);
        background: var(--_surface);
      }
      textarea {
        flex: 1;
        min-width: 0;
        min-height: 40px;
        max-height: ${MAX_HEIGHT}px;
        resize: none;
        field-sizing: content;
        padding: 9px 12px;
        border: 1px solid var(--_control-line);
        border-radius: calc(var(--_radius) + 2px);
        background: var(--_bg);
        line-height: 1.4;
        transition:
          border-color 0.15s,
          box-shadow 0.15s;
      }
      textarea::placeholder {
        color: var(--_ink-soft);
        opacity: 1;
      }
      textarea:focus {
        border-color: var(--_accent-ink);
        /* Invisible, except in forced-colors mode, which drops box-shadow. */
        outline: 2px solid transparent;
        box-shadow: 0 0 0 3px var(--_accent-ring);
      }
      textarea:disabled {
        opacity: 0.55;
      }
      @media (max-width: 480px) {
        textarea {
          font-size: 16px;
        }
      }
    `,
  ];

  @property() placeholder = 'Write a message…';
  /** Accessible label of the text area. */
  @property() label = 'Message';
  @property({ attribute: 'send-label' }) sendLabel = 'Send';
  @property({ type: Boolean, reflect: true }) disabled = false;

  @state() private value = '';
  @query('textarea') private textarea!: HTMLTextAreaElement;
  private typing = false;
  private typingTimer?: ReturnType<typeof setTimeout>;
  private typingSentAt = 0;
  /** Where the composer was attached: the parent, then the root as a fallback. */
  private anchors: Node[] = [];

  render() {
    return html`
      <label class="sr" for="message">${this.label}</label>
      <textarea
        part="textarea"
        id="message"
        rows="1"
        .value=${live(this.value)}
        placeholder=${this.placeholder}
        ?disabled=${this.disabled}
        @input=${this.onInput}
        @keydown=${this.onKeydown}
      ></textarea>
      <chat-button
        square
        label=${this.sendLabel}
        ?disabled=${this.disabled || !this.value.trim()}
        @click=${this.send}
        >${sendIcon}</chat-button
      >
    `;
  }

  /** Sends the current text, if any. */
  send() {
    const text = this.value.trim();
    if (!text || this.disabled) return;
    this.dispatchEvent(new CustomEvent('chat-send', { detail: { text }, bubbles: true, composed: true }));
    this.value = '';
    this.setTyping(false);
    this.updateComplete.then(() => {
      this.autosize();
      this.textarea.focus();
    });
  }

  private onInput() {
    this.value = this.textarea.value;
    this.autosize();
    clearTimeout(this.typingTimer);
    if (!this.value.trim()) return this.setTyping(false);
    this.setTyping(true);
    this.typingTimer = setTimeout(() => this.setTyping(false), TYPING_IDLE_MS);
  }

  private setTyping(typing: boolean, target: EventTarget = this) {
    if (!typing) clearTimeout(this.typingTimer);
    const refresh = typing && Date.now() - this.typingSentAt >= TYPING_IDLE_MS;
    if (typing === this.typing && !refresh) return;
    this.typing = typing;
    if (typing) this.typingSentAt = Date.now();
    target.dispatchEvent(new CustomEvent('chat-typing', { detail: { typing }, bubbles: true, composed: true }));
  }

  connectedCallback() {
    super.connectedCallback();
    this.anchors = [this.parentNode, this.getRootNode()].filter((n): n is Node => !!n);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    // An event from a removed element reaches no one: announce the end of
    // typing from where the composer was, if that is still in the page.
    const target = this.anchors.find((n) => n.isConnected);
    this.anchors = [];
    if (target) this.setTyping(false, target);
    else clearTimeout(this.typingTimer);
  }

  private onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.send();
    }
  }

  // Fallback for browsers without `field-sizing: content`.
  private autosize() {
    if (supportsFieldSizing) return;
    this.textarea.style.height = 'auto';
    this.textarea.style.height = `${Math.min(this.textarea.scrollHeight + 2, MAX_HEIGHT)}px`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-composer': ChatComposer;
  }
}
