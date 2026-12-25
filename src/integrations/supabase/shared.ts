import type { SupabaseClient } from '@supabase/supabase-js';
import type { CaptchaProvider } from '../captcha/types.js';

/** Settings every Supabase connection takes. All of them are public: never pass a secret or service role key. */
export interface SupabaseConnectionOptions {
  /** The project URL, e.g. https://xyz.supabase.co */
  url: string;
  /** The publishable (or anon) key. */
  key: string;
  /** Needed when captcha protection is on in Authentication → Attack Protection. */
  captcha?: CaptchaProvider;
  /** localStorage key of the Supabase auth session. */
  authStorageKey?: string;
}

/** Loads supabase-js on first use, so pages don't pay for it upfront. */
export function lazyClient({ url, key, authStorageKey }: SupabaseConnectionOptions) {
  let promise: Promise<SupabaseClient> | null = null;
  return () =>
    (promise ??= (async () => {
      if (!url || !key) throw new Error('The Supabase chat needs a project URL and key.');
      const { createClient } = await import('@supabase/supabase-js');
      return createClient(url, key, authStorageKey ? { auth: { storageKey: authStorageKey } } : undefined);
    })().catch((err) => {
      // Let the next attempt try again, e.g. after a network hiccup.
      promise = null;
      throw err;
    }));
}

export interface ConversationRow {
  id: string;
  visitor_id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  from_admin: boolean;
  sender_name: string | null;
  text: string;
  created_at: string;
}

export const CONVERSATION_COLUMNS = 'id, visitor_id, name, email, phone, created_at';
export const MESSAGE_COLUMNS = 'id, conversation_id, sender_id, from_admin, sender_name, text, created_at';

/** Postgres timestamps carry microseconds, which Date.parse doesn't accept everywhere. */
export const parseTimestamp = (value: string) => Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
