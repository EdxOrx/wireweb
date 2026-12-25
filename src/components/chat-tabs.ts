import { LitElement, html, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { base } from './shared/theme.js';

export interface TabOption {
  value: string;
  label: string;
  /** Optional count shown after the label, e.g. unread chats. */
  count?: number;
}

/**
 * Segmented tab control. Arrow keys move between tabs.
 *
 * @fires chat-tab-change - `{ value }` when the user picks a tab.
 */
@customElement('chat-tabs')
export class ChatTabs extends LitElement {
  static styles = [
    base,
    css`
      :host {
        display: flex;
        gap: 4px;
        padding: 3px;
        border-radius: calc(var(--_radius) - 1px);
        background: var(--_surface-2);
      }
      button {
        flex: 1;
        height: 30px;
        border: 0;
        border-radius: calc(var(--_radius) - 3px);
        background: transparent;
        color: var(--_ink-soft);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      button:hover {
        color: var(--_ink);
      }
      button[aria-selected='true'] {
        background: var(--_surface);
        color: var(--_ink);
        box-shadow: 0 1px 2px var(--_shadow-color-near);
      }
      .count {
        /* Also separates it from the label in the accessible name: "Unread 4". */
        display: inline-block;
        margin-left: 4px;
        font-variant-numeric: tabular-nums;
      }
    `,
  ];

  @property({ attribute: false }) tabs: TabOption[] = [];
  @property() value = '';
  /** Accessible name of the tab list. */
  @property() label = '';

  private internals = this.attachInternals();

  willUpdate() {
    this.internals.role = 'tablist';
    this.internals.ariaLabel = this.label;
  }

  render() {
    return this.tabs.map(
      (tab) => html`<button
        role="tab"
        type="button"
        aria-selected=${String(tab.value === this.value)}
        tabindex=${tab.value === this.value ? 0 : -1}
        @click=${() => this.select(tab.value)}
        @keydown=${this.onKeydown}
      >
        ${tab.label}${tab.count ? html`<span class="count">${tab.count}</span>` : nothing}
      </button>`,
    );
  }

  private select(value: string) {
    if (value === this.value) return;
    this.value = value;
    this.dispatchEvent(new CustomEvent('chat-tab-change', { detail: { value }, bubbles: true, composed: true }));
  }

  private onKeydown(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const index = this.tabs.findIndex((t) => t.value === this.value);
    const next = this.tabs[(index + step + this.tabs.length) % this.tabs.length];
    this.select(next.value);
    this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLButtonElement>('button[aria-selected="true"]')?.focus(),
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chat-tabs': ChatTabs;
  }
}
