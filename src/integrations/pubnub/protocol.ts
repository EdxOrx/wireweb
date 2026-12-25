/**
 * Message shapes shared by the PubNub visitor connection, the PubNub admin
 * transport and your server (token endpoints, bots). Safe to import on a server.
 */

export const REQUESTS_CHANNEL = 'chat.requests';
/** The user id the admin (and the bot replying for them) publishes as. */
export const ADMIN_ID = 'admin';
/** Every chat channel starts with this; the admin's token covers all of them. */
export const CHAT_CHANNEL_PATTERN = '^chat\\..*$';

/** A new visitor's user id and their own channel. */
export function newVisitor() {
  const uuid = `visitor-${crypto.randomUUID()}`;
  return { uuid, channel: `chat.${uuid}` };
}

const VISITOR_CHANNEL_RE = /^chat\.visitor-[0-9a-f-]{36}$/;
export const isVisitorChannel = (channel: string) => VISITOR_CHANNEL_RE.test(channel);

export interface TextPayload {
  type: 'text';
  text: string;
  sender: string;
  name?: string;
  ts?: number;
  /** Client id, so a sender can match the echo of its own message. */
  id?: string;
  /** Set on replies written by a bot. */
  bot?: boolean;
}

export interface StartedPayload {
  type: 'chat_started';
  uuid: string;
  channel: string;
  name?: string;
  email?: string;
  phone?: string;
  ts?: number;
}

export const isText = (m: unknown): m is TextPayload => (m as TextPayload)?.type === 'text';
export const isStarted = (m: unknown): m is StartedPayload => (m as StartedPayload)?.type === 'chat_started';

interface StatusEvent {
  category?: string;
  error?: unknown;
}

/** The token expired or was revoked. The SDK's event engine puts the cause in `error`. */
export const isAccessDenied = (e: StatusEvent) =>
  e.category === 'PNAccessDeniedCategory' || e.error === 'PNAccessDeniedCategory';

/** The event engine gave up on the subscription: nothing arrives until `reconnect()`. */
export const isSubscriptionLost = (e: StatusEvent) =>
  e.category === 'PNConnectionErrorCategory' || e.category === 'PNDisconnectedUnexpectedlyCategory';

export const isConnected = (e: StatusEvent) =>
  e.category === 'PNConnectedCategory' || e.category === 'PNReconnectedCategory';

/** Wait before reconnecting a lost subscription. */
export const RECONNECT_DELAY_MS = 5000;

/**
 * PubNub Mobile Push forwards this to FCM for every device the admin app
 * registered on the channel. "default" matches the Android channel created by the app.
 */
export function adminPushPayload(title: string, body: string, channel: string) {
  return {
    notification: { title, body: body.slice(0, 200) },
    android: { notification: { channel_id: 'default', tag: channel } },
    data: { channel },
  };
}
