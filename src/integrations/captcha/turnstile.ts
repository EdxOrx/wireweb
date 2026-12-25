import type { CaptchaProvider } from './types.js';

/**
 * Cloudflare Turnstile. The script loads on the first `getToken()`, and the
 * challenge stays invisible unless Cloudflare wants the person to interact:
 * then it shows centered over the page (or in your own `container`, which gets
 * the "active" class meanwhile).
 *
 * The default overlay is a modal dialog: it takes focus, makes the page behind
 * it inert, and can be cancelled. With your own `container`, that's up to you.
 *
 *   const captcha = new TurnstileCaptcha({ siteKey: '0x4AAA…' });
 */

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export interface TurnstileOptions {
  /** The widget's site key from the Cloudflare dashboard (public). */
  siteKey: string;
  /** Where the challenge shows up. By default, an overlay this creates over the page. */
  container?: HTMLElement;
  /** Turnstile's appearance mode. Default "interaction-only". */
  appearance?: 'always' | 'execute' | 'interaction-only';
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<Turnstile> | null = null;

function loadTurnstile() {
  scriptPromise ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    const fail = () => {
      // Let the next attempt try again, e.g. after a network hiccup.
      scriptPromise = null;
      script.remove();
      reject(new Error("Couldn't load the captcha. Check your connection and try again."));
    };
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** Codes: https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/ */
function describeError(code?: string) {
  if (String(code) === '110200') {
    return `The captcha isn't allowed on ${location.hostname}. Add it to the widget's hostnames in Cloudflare. (110200)`;
  }
  return `The captcha check failed. Please try again.${code ? ` (${code})` : ''}`;
}

/** The focused element, looking into shadow roots. */
function deepActiveElement() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : null;
}

/** Centered modal around the challenge. Invisible and inactive until it needs the person. */
class ChallengeOverlay {
  /** Turnstile renders in here. */
  readonly container = document.createElement('div');
  onCancel?: () => void;

  private root = document.createElement('div');
  private dialog = document.createElement('div');
  private cancel = document.createElement('button');
  private active = false;
  private inerted: HTMLElement[] = [];
  private returnFocus: HTMLElement | null = null;

  constructor() {
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      display: 'grid',
      placeItems: 'center',
      pointerEvents: 'none',
    });
    Object.assign(this.dialog.style, { display: 'grid', gap: '12px', justifyItems: 'center' });
    Object.assign(this.cancel.style, { font: '600 14px system-ui, sans-serif', padding: '8px 16px', cursor: 'pointer' });
    this.cancel.type = 'button';
    this.cancel.textContent = 'Cancel';
    this.cancel.hidden = true;
    this.cancel.addEventListener('click', () => this.onCancel?.());
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.active) this.onCancel?.();
    });
    this.dialog.append(this.container, this.cancel);
    this.root.append(this.dialog);
    document.body.append(this.root);
  }

  get isConnected() {
    return this.root.isConnected;
  }

  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    this.cancel.hidden = !active;
    Object.assign(this.root.style, { background: active ? 'rgb(0 0 0 / 0.5)' : '', pointerEvents: active ? 'auto' : 'none' });
    Object.assign(this.dialog.style, {
      padding: active ? '20px' : '',
      borderRadius: '12px',
      background: active ? 'Canvas' : '',
      color: 'CanvasText',
    });

    if (active) {
      this.returnFocus = deepActiveElement();
      this.dialog.setAttribute('role', 'dialog');
      this.dialog.setAttribute('aria-modal', 'true');
      this.dialog.setAttribute('aria-label', 'Security check');
      this.dialog.tabIndex = -1;
      this.inerted = [...document.body.children].filter(
        (el): el is HTMLElement => el instanceof HTMLElement && el !== this.root && !el.inert,
      );
      this.inerted.forEach((el) => (el.inert = true));
      this.dialog.focus();
    } else {
      for (const name of ['role', 'aria-modal', 'aria-label', 'tabindex']) this.dialog.removeAttribute(name);
      this.inerted.forEach((el) => (el.inert = false));
      this.inerted = [];
      this.returnFocus?.focus();
      this.returnFocus = null;
    }
  }
}

export class TurnstileCaptcha implements CaptchaProvider {
  private overlay?: ChallengeOverlay;

  constructor(private options: TurnstileOptions) {}

  async getToken(): Promise<string> {
    if (!this.options.siteKey) throw new Error('The captcha has no site key.');
    const turnstile = await loadTurnstile();
    const overlay = this.options.container ? undefined : this.getOverlay();
    const container = this.options.container ?? overlay!.container;
    const setActive = (active: boolean) => {
      if (overlay) overlay.setActive(active);
      else container.classList.toggle('active', active);
    };

    return new Promise((resolve, reject) => {
      let widgetId = '';
      const finish = () => {
        setActive(false);
        // Removing the widget from inside its own callback isn't safe, so wait a tick.
        setTimeout(() => turnstile.remove(widgetId));
      };

      if (overlay) {
        overlay.onCancel = () => {
          finish();
          reject(new Error('The captcha was cancelled. Please try again.'));
        };
      }

      widgetId = turnstile.render(container, {
        sitekey: this.options.siteKey,
        appearance: this.options.appearance ?? 'interaction-only',
        callback: (token: string) => {
          finish();
          resolve(token);
        },
        'error-callback': (code?: string) => {
          finish();
          reject(new Error(describeError(code)));
          return true;
        },
        'timeout-callback': () => {
          finish();
          reject(new Error('The captcha timed out. Please try again.'));
        },
        'before-interactive-callback': () => setActive(true),
        'after-interactive-callback': () => setActive(false),
      });
    });
  }

  private getOverlay() {
    if (!this.overlay?.isConnected) this.overlay = new ChallengeOverlay();
    return this.overlay;
  }
}
