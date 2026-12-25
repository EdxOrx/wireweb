import type { CaptchaProvider } from './types.js';

declare global {
  interface Window {
    /** Added by react-native-webview to pages opened inside an app. */
    ReactNativeWebView?: { postMessage(data: string): void };
  }
}

/**
 * Runs a captcha for the phone app. Captchas only work in a browser, so the app opens
 * a page of your website that calls this, and gets back one of:
 *
 *   { type: 'captcha-token', token } | { type: 'captcha-error', message }
 *
 *   sendCaptchaToApp(new TurnstileCaptcha({ siteKey: '0x4AAA…' }));
 *
 * Resolves to false, without running the captcha, if the page isn't open in the app.
 */
export async function sendCaptchaToApp(captcha: CaptchaProvider): Promise<boolean> {
  const app = window.ReactNativeWebView;
  if (!app) return false;

  try {
    const token = await captcha.getToken();
    app.postMessage(JSON.stringify({ type: 'captcha-token', token }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    app.postMessage(JSON.stringify({ type: 'captcha-error', message }));
  }
  return true;
}
