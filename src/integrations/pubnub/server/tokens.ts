import { ADMIN_ID, CHAT_CHANNEL_PATTERN, newVisitor, REQUESTS_CHANNEL } from '../protocol.js';
import { hasKeys, json, readBody, refuse, serverClient, type Handler, type PubNubServerKeys, type RequestLimitOptions } from './shared.js';

/**
 * The token endpoints PubNubVisitorConnection and PubNubAdminTransport call.
 * Both take a standard Request and return a Response, so they fit any server
 * (Astro, Next.js, Netlify/Vercel functions, Hono, Bun.serve…).
 *
 * They are public: use `allowRequest` to limit guesses of the admin key and
 * how many chats someone can start.
 */

interface TokenOptions extends PubNubServerKeys, RequestLimitOptions {
  /** Where visitors announce new chats, the same as PubNubAdminTransport's. Default 'chat.requests'. */
  requestsChannel?: string;
}

export interface VisitorTokenOptions extends TokenOptions {
  /** How long a visitor's chat lasts. Default 1440 minutes (24 h). */
  ttlMinutes?: number;
}

export interface AdminTokenOptions extends TokenOptions {
  /** The password typed on the inbox's sign-in screen. Make it long and random. */
  adminKey: string;
  /** How long a sign-in lasts. Default 1440 minutes (24 h); PubNub's maximum is 43200 (30 days). */
  ttlMinutes?: number;
  /** The site allowed to sign in from a browser, e.g. 'https://admin.example.com'. Default '*', any. */
  allowedOrigin?: string;
}

const DEFAULT_TTL_MINUTES = 1440;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanText = (value: unknown, maxLength: number) => (typeof value === 'string' ? value.trim().slice(0, maxLength) : '');

/**
 * POST { name, email, phone } → starts a chat: a channel of its own for the
 * visitor and a token that can only use it (and announce itself on the requests channel).
 */
export function createVisitorTokenHandler(options: VisitorTokenOptions): Handler {
  const { ttlMinutes = DEFAULT_TTL_MINUTES, requestsChannel = REQUESTS_CHANNEL } = options;

  return async (request) => {
    if (!hasKeys(options)) return json({ error: 'Chat is not configured.' }, 500);
    const refused = await refuse(options, request);
    if (refused) return refused;

    const body = await readBody(request);
    if (!body) return json({ error: 'Invalid request body.' }, 400);

    const name = cleanText(body.name, 120);
    const email = cleanText(body.email, 254);
    const phone = cleanText(body.phone, 40);
    if (!name || !email || !phone) return json({ error: 'Name, email, and phone are required.' }, 400);
    if (!EMAIL_RE.test(email)) return json({ error: 'Invalid email address.' }, 400);

    const { uuid, channel } = newVisitor();

    try {
      const token = await serverClient(options).grantToken({
        ttl: ttlMinutes,
        authorized_uuid: uuid,
        resources: {
          channels: {
            [channel]: { read: true, write: true },
            [requestsChannel]: { write: true },
          },
        },
      });

      return json({
        uuid,
        channel,
        requestsChannel,
        token,
        publishKey: options.publishKey,
        subscribeKey: options.subscribeKey,
        ttlMinutes,
      });
    } catch (err) {
      console.error('pubnub visitor token error', err);
      return json({ error: 'Could not start chat.' }, 500);
    }
  };
}

const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** Compares hashes, always all of them, so the time it takes says nothing about the key. */
async function isSameKey(provided: string, expected: string) {
  const [a, b] = await Promise.all([sha256(provided), sha256(expected)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

const corsHeaders = (origin: string): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
});

/**
 * GET with "Authorization: Bearer <admin key>" → a token for every chat
 * channel. Answers OPTIONS preflights too, so other origins can sign in.
 */
export function createAdminTokenHandler(options: AdminTokenOptions): Handler {
  const { ttlMinutes = DEFAULT_TTL_MINUTES, requestsChannel = REQUESTS_CHANNEL, allowedOrigin = '*' } = options;
  const cors = corsHeaders(allowedOrigin);
  const access = { read: true, write: true };

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!options.adminKey || !hasKeys(options)) return json({ error: 'Admin chat is not configured.' }, 500, cors);
    const refused = await refuse(options, request, cors);
    if (refused) return refused;

    const provided = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    if (!(await isSameKey(provided, options.adminKey))) return json({ error: 'Unauthorized.' }, 401, cors);

    try {
      const token = await serverClient(options).grantToken({
        ttl: ttlMinutes,
        authorized_uuid: ADMIN_ID,
        patterns: { channels: { [CHAT_CHANNEL_PATTERN]: access } },
        resources: {
          // The phone app keeps its push tokens in the admin's own metadata.
          uuids: { [ADMIN_ID]: { get: true, update: true } },
          // The pattern already covers the default one.
          ...(!new RegExp(CHAT_CHANNEL_PATTERN).test(requestsChannel) && { channels: { [requestsChannel]: access } }),
        },
      });
      return json({ token, publishKey: options.publishKey, subscribeKey: options.subscribeKey, ttlMinutes }, 200, cors);
    } catch (err) {
      console.error('pubnub admin token error', err);
      return json({ error: 'Could not grant admin token.' }, 500, cors);
    }
  };
}
