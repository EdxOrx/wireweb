// Sends an Expo push notification to every admin device when a visitor writes.
// Triggered by a Database Webhook on INSERT into public.chat_messages (see the README).
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
// Expo rejects pushes over 4096 bytes in total, and messages can be 4000 characters long
const MAX_TITLE_LENGTH = 100;
const MAX_BODY_LENGTH = 200;

type WebhookPayload = {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: { id: string } | null;
};

type ExpoPushTicket = {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
};

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const webhookSecret = Deno.env.get('CHAT_PUSH_SECRET');

// Counts whole characters, so an emoji is never cut in half
function truncate(text: string, maxLength: number) {
  const characters = Array.from(text);
  return characters.length > maxLength ? `${characters.slice(0, maxLength - 1).join('')}…` : text;
}

function fail(what: string, error: unknown) {
  console.error(what, error);
  return new Response(what, { status: 500 });
}

Deno.serve(async (req) => {
  // Visitors have a valid Supabase token too, so only the webhook's own secret proves the caller
  if (!webhookSecret) return fail('CHAT_PUSH_SECRET is not set', null);
  if (req.headers.get('x-chat-push-secret') !== webhookSecret) {
    return new Response('unauthorized', { status: 401 });
  }

  const payload: WebhookPayload = await req.json();
  if (payload.type !== 'INSERT' || payload.table !== 'chat_messages' || !payload.record) {
    return new Response('ignored');
  }

  const { data: message, error: messageError } = await supabase
    .from('chat_messages')
    .select('conversation_id, text, from_admin, chat_conversations (name, email, phone)')
    .eq('id', payload.record.id)
    .maybeSingle();
  if (messageError) return fail('Could not load the message', messageError);

  // No notification for the admin's own replies
  if (!message || message.from_admin) return new Response('ignored');

  // Only current admins: someone removed from chat_admins may still have tokens stored
  const { data: admins, error: adminsError } = await supabase.from('chat_admins').select('user_id');
  if (adminsError) return fail('Could not load the admins', adminsError);

  const { data: tokens, error: tokensError } = await supabase
    .from('chat_push_tokens')
    .select('token')
    .in('user_id', admins.map((admin) => admin.user_id));
  if (tokensError) return fail('Could not load the push tokens', tokensError);
  if (tokens.length === 0) return new Response('no devices');

  const conversation = message.chat_conversations as unknown as { name: string; email: string | null; phone: string | null };
  const pushes = tokens.map(({ token }) => ({
    to: token,
    title: truncate(conversation.name, MAX_TITLE_LENGTH),
    body: truncate(message.text, MAX_BODY_LENGTH),
    sound: 'default',
    channelId: 'default',
    // Read by the app to open the chat (ChatNotificationData in use-push-notifications.ts, webchat repo)
    data: {
      channel: message.conversation_id,
      name: conversation.name,
      email: conversation.email ?? '',
      phone: conversation.phone ?? '',
    },
  }));

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(pushes),
  });
  if (!response.ok) return fail(`Expo answered ${response.status}`, await response.text());

  // Tickets come back in the order pushes were sent
  const { data: tickets = [] }: { data?: ExpoPushTicket[] } = await response.json();
  const deadTokens: string[] = [];
  tickets.forEach((ticket, i) => {
    if (ticket.status !== 'error') return;
    // Forget devices that uninstalled the app
    if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(pushes[i].to);
    else console.error('Expo rejected a push', ticket.details?.error, ticket.message);
  });

  if (deadTokens.length > 0) {
    const { error } = await supabase.from('chat_push_tokens').delete().in('token', deadTokens);
    if (error) console.error('Could not remove dead push tokens', error);
  }

  return new Response('ok');
});
