import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { base } from './shared/theme.js';

/** Centered system note inside the thread, e.g. "Chat started". */
@customElement('chat-notice')
export class ChatNotice extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: block;
        align-self: center;
        max-width: 34ch;
        margin-inline: auto;
        padding: 7px 11px;
        border-radius: 10px;
        background: var(--_surface-2);
        color: var(--_ink-soft);
        font-size: 12px;
        text-align: center;
      }
    `,
  ];

  render() {
    return html`<slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-notice': ChatNotice;
  }
}
