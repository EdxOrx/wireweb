import { afterEach, expect, test, vi } from 'vitest';
import { sendCaptchaToApp, TurnstileCaptcha } from './index.js';

afterEach(() => vi.unstubAllGlobals());

const openInApp = () => {
  const postMessage = vi.fn();
  vi.stubGlobal('window', { ReactNativeWebView: { postMessage } });
  return () => postMessage.mock.calls.map(([data]) => JSON.parse(data));
};

test('the app gets the token', async () => {
  const sent = openInApp();
  expect(await sendCaptchaToApp({ getToken: async () => 'abc' })).toBe(true);
  expect(sent()).toEqual([{ type: 'captcha-token', token: 'abc' }]);
});

test('the app gets the reason a captcha failed', async () => {
  const sent = openInApp();
  await sendCaptchaToApp({ getToken: async () => Promise.reject(new Error('Timed out')) });
  await sendCaptchaToApp(new TurnstileCaptcha({ siteKey: '' }));
  expect(sent()).toEqual([
    { type: 'captcha-error', message: 'Timed out' },
    { type: 'captcha-error', message: 'The captcha has no site key.' },
  ]);
});

test('nothing runs in a normal browser', async () => {
  vi.stubGlobal('window', {});
  const getToken = vi.fn();
  expect(await sendCaptchaToApp({ getToken })).toBe(false);
  expect(getToken).not.toHaveBeenCalled();
});
