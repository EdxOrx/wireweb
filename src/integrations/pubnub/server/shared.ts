import PubNub from 'pubnub';

/** The PubNub keys a server handler needs. The secret key never leaves your server. */
export interface PubNubServerKeys {
  publishKey: string;
  subscribeKey: string;
  secretKey: string;
}

export type Handler = (request: Request) => Promise<Response>;

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export const hasKeys = (keys: PubNubServerKeys) => !!(keys.publishKey && keys.subscribeKey && keys.secretKey);

export const serverClient = ({ publishKey, subscribeKey, secretKey }: PubNubServerKeys, userId = 'server') =>
  new PubNub({ publishKey, subscribeKey, secretKey, userId });
