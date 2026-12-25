import PubNub from 'pubnub';

/** The PubNub keys a server handler needs. The secret key never leaves your server. */
export interface PubNubServerKeys {
  publishKey: string;
  subscribeKey: string;
  secretKey: string;
}

export type Handler = (request: Request) => Promise<Response>;

export interface RequestLimitOptions {
  /**
   * Decides whether to serve a request; false answers 429. These endpoints are
   * public, so connect it to a rate limiter (e.g. by IP address) that all your
   * server's instances share. Without it, nothing is limited.
   */
  allowRequest?: (request: Request) => boolean | Promise<boolean>;
}

/** The response for a request `allowRequest` turns down, or null to go on. */
export async function refuse({ allowRequest }: RequestLimitOptions, request: Request, headers?: Record<string, string>) {
  try {
    if (!allowRequest || (await allowRequest(request))) return null;
  } catch (err) {
    console.error('allowRequest failed', err);
    return json({ error: 'Try again later.' }, 503, headers);
  }
  return json({ error: 'Too many requests. Try again later.' }, 429, headers);
}

/** The request's JSON body, or null if it isn't a JSON object. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export const hasKeys = (keys: PubNubServerKeys) => !!(keys.publishKey && keys.subscribeKey && keys.secretKey);

export const serverClient = ({ publishKey, subscribeKey, secretKey }: PubNubServerKeys, userId = 'server') =>
  new PubNub({ publishKey, subscribeKey, secretKey, userId });
