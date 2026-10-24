import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';

/** Unread counter pill. Hides itself when `count` is 0. */
@customElement('chat-badge')
export class ChatBadge extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: inline-grid;
        place-items: center;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        border-radius: 10px;
        border: 2px solid var(--_surface);
        background: var(--_danger);
        color: var(--_on-danger);
        font-size: 11px;
        font-weight: 600;
        line-height: 1;
        font-variant-numeric: tabular-nums;
      }
      :host([empty]) {
        display: none;
      }
    `,
  ];

  @property({ type: Number }) count = 0;
  /** Counts above this render as "max+". */
  @property({ type: Number }) max = 9;

  willUpdate() {
    this.toggleAttribute('empty', this.count <= 0);
  }

  render() {
    return html`${this.count > this.max ? `${this.max}+` : this.count}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-badge': ChatBadge;
  }
}
