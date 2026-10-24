import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';
import { initials } from './shared/utils.js';

/** Round avatar showing up to two initials of `name`. */
@customElement('chat-avatar')
export class ChatAvatar extends LitElement {
  static styles = [
    base,
    css`
      :host {
        --_size: 28px;
        display: inline-grid;
        place-items: center;
        flex: none;
        width: var(--_size);
        height: var(--_size);
        border-radius: 50%;
        background: var(--_surface-2);
        color: var(--_ink);
        font-weight: 600;
        font-size: calc(var(--_size) * 0.4);
        line-height: 1;
        user-select: none;
      }
      :host([size='lg']) {
        --_size: 40px;
      }
      :host([accent]) {
        background: var(--_accent);
        color: var(--_on-accent);
      }
      :host([colored]) {
        background: var(--_avatar-bg);
        color: oklch(from var(--_avatar-bg) clamp(0.2, (0.62 - l) * 1000, 1) 0 h);
      }
    `,
  ];

  @property() name = '';
  /** Use the brand color as background (used for the current user). */
  @property({ type: Boolean, reflect: true }) accent = false;
  @property({ reflect: true }) size: 'md' | 'lg' = 'md';
  /** Custom background, e.g. a per-visitor color. Text color is derived. */
  @property() color = '';

  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'img';
    this.internals.ariaLabel = this.name;
    this.toggleAttribute('colored', !!this.color);
    if (this.color) this.style.setProperty('--_avatar-bg', this.color);
    else this.style.removeProperty('--_avatar-bg');
  }

  render() {
    return html`${initials(this.name)}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-avatar': ChatAvatar;
  }
}
