// Sends an Expo push notification to the admin's phones when a visitor writes.
// A PubNub Function: type "After Publish or Fire", channel chat.* (see the README).
// It runs on PubNub's servers, so it can't import anything from this repo.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const ADMIN_ID = 'admin';
const REQUESTS_CHANNEL = 'chat.requests';
// Where the phone app saves its push tokens, comma-separated (src/chat/adapters/pubnub.ts, webchat repo)
const PUSH_TOKENS_FIELD = 'expoPushTokens';
const VISITOR_CHANNEL = /^chat\.(visitor-[0-9a-f-]{36})$/;

// Expo rejects pushes over 4096 bytes in total. Counts whole characters, so an emoji is never cut in half.
function truncate(value, maxLength) {
  const characters = Array.from(typeof value === 'string' ? value : '');
  return characters.length > maxLength ? `${characters.slice(0, maxLength - 1).join('')}…` : characters.join('');
}

// The visitor's email and phone, which the app shows when the notification opens the chat
async function loadContact(pubnub, channel) {
  try {
    const result = await pubnub.fetchMessages({ channels: [REQUESTS_CHANNEL], count: 100 });
    const items = (result.channels && result.channels[REQUESTS_CHANNEL]) || [];
    const started = items.filter((item) => item.message && item.message.channel === channel && channel === `chat.${item.uuid}`);
    return started.length > 0 ? started[started.length - 1].message : {};
  } catch (err) {
    console.log('Could not load the contact details', err);
    return {};
  }
}

export default async (request) => {
  const channel = request.channels[0];
  const message = request.message;

  // Only a visitor writing in their own chat: skips the admin, the AI agent and chat announcements.
  // The publisher's id is tied to their token. The message's own `sender` is a fallback: only
  // that visitor and the admin can publish here, so the worst it allows is a missed push.
  const visitor = VISITOR_CHANNEL.exec(channel);
  const isText = !!message && message.type === 'text' && typeof message.text === 'string';
  const publisher = (request.params && request.params.uuid) || (message && message.sender);
  if (!visitor || !isText || publisher !== visitor[1]) {
    console.log('Skipped, not a visitor message', channel, publisher);
    return request.ok();
  }

  const pubnub = require('pubnub');
  const xhr = require('xhr');

  try {
    const metadata = await pubnub.objects.getUUIDMetadata({ uuid: ADMIN_ID, include: { customFields: true } });
    const custom = metadata.data.custom || {};
    const tokens = String(custom[PUSH_TOKENS_FIELD] || '').split(',').filter(Boolean);
    if (tokens.length === 0) {
      console.log('No phones to notify');
      return request.ok();
    }

    const contact = await loadContact(pubnub, channel);
    const name = truncate(message.name || contact.name, 100) || 'Visitor';
    const pushes = tokens.map((token) => ({
      to: token,
      title: name,
      body: truncate(message.text, 200),
      sound: 'default',
      channelId: 'default',
      // Read by the app to open the chat (ChatNotificationData in use-push-notifications.ts, webchat repo)
      data: { channel, name, email: truncate(contact.email, 320), phone: truncate(contact.phone, 50) },
    }));

    // Rejects if Expo doesn't answer 2xx
    const response = await xhr.fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(pushes),
    });

    // Tickets come back in the order pushes were sent
    const tickets = JSON.parse(response.body).data || [];
    const isDead = (ticket) => !!ticket && ticket.status === 'error' && !!ticket.details && ticket.details.error === 'DeviceNotRegistered';
    tickets.forEach((ticket) => {
      if (ticket.status === 'error' && !isDead(ticket)) console.log('Expo rejected a push', ticket.message);
    });

    // Forget phones that uninstalled the app
    const alive = tokens.filter((_token, i) => !isDead(tickets[i]));
    if (alive.length < tokens.length) {
      await pubnub.objects.setUUIDMetadata({
        uuid: ADMIN_ID,
        data: { custom: Object.assign({}, custom, { [PUSH_TOKENS_FIELD]: alive.join(',') }) },
      });
    }
    console.log(`Notified ${alive.length} phone(s)`);
  } catch (err) {
    console.log('Could not send the notification', err);
  }
  return request.ok();
};
