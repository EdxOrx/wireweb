import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme';
import { initials } from './shared/utils';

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
    `,
  ];

  @property() name = '';
  /** Use the brand color as background (used for the current user). */
  @property({ type: Boolean, reflect: true }) accent = false;
  @property({ reflect: true }) size: 'md' | 'lg' = 'md';

  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'img';
    this.internals.ariaLabel = this.name;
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
