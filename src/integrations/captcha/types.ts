/**
 * Anything that can produce a single-use captcha token, e.g. TurnstileCaptcha.
 * Backends that require a captcha on sign-in (like Supabase with captcha
 * protection on) take one of these.
 */
export interface CaptchaProvider {
  getToken(): Promise<string>;
}
