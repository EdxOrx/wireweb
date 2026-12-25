import { ADMIN_ID, CHAT_CHANNEL_PATTERN, newVisitor, REQUESTS_CHANNEL } from '../protocol.js';
import { hasKeys, json, serverClient, type Handler, type PubNubServerKeys } from './shared.js';

/**
 * The token endpoints PubNubVisitorConnection and PubNubAdminTransport call.
 * Both take a standard Request and return a Response, so they fit any server
 * (Astro, Next.js, Netlify/Vercel functions, Hono, Bun.serve…).
 */

export interface VisitorTokenOptions extends PubNubServerKeys {
  /** How long a visitor's chat lasts. Default 1440 minutes (24 h). */
  ttlMinutes?: number;
}

export interface AdminTokenOptions extends PubNubServerKeys {
  /** The password typed on the inbox's sign-in screen. */
  adminKey: string;
  /** Default 43200 minutes (30 days), PubNub's maximum. */
  ttlMinutes?: number;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST { name, email, phone } → starts a chat: a channel of its own for the
 * visitor and a token that can only use it (and announce itself on chat.requests).
 */
export function createVisitorTokenHandler(options: VisitorTokenOptions): Handler {
  const { ttlMinutes = 1440 } = options;

  return async (request) => {
    if (!hasKeys(options)) return json({ error: 'Chat is not configured.' }, 500);

    let body: { name?: string; email?: string; phone?: string };
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid request body.' }, 400);
    }

    const name = (body.name ?? '').trim().slice(0, 120);
    const email = (body.email ?? '').trim().slice(0, 254);
    const phone = (body.phone ?? '').trim().slice(0, 40);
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
            [REQUESTS_CHANNEL]: { write: true },
          },
        },
      });

      return json({
        uuid,
        channel,
        requestsChannel: REQUESTS_CHANNEL,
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

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
};

/**
 * GET with "Authorization: Bearer <admin key>" → a token for every chat
 * channel. Answers OPTIONS preflights too, so other origins can sign in.
 */
export function createAdminTokenHandler(options: AdminTokenOptions): Handler {
  const { ttlMinutes = 43200 } = options;

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!options.adminKey || !hasKeys(options)) return json({ error: 'Admin chat is not configured.' }, 500, CORS);

    const provided = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (provided !== options.adminKey) return json({ error: 'Unauthorized.' }, 401, CORS);

    try {
      const token = await serverClient(options).grantToken({
        ttl: ttlMinutes,
        authorized_uuid: ADMIN_ID,
        patterns: { channels: { [CHAT_CHANNEL_PATTERN]: { read: true, write: true } } },
      });
      return json(
        { token, publishKey: options.publishKey, subscribeKey: options.subscribeKey, ttlMinutes },
        200,
        CORS,
      );
    } catch (err) {
      console.error('pubnub admin token error', err);
      return json({ error: 'Could not grant admin token.' }, 500, CORS);
    }
  };
}
