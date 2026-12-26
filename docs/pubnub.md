# Set up PubNub

Your website needs a server, or serverless functions, for this. If it doesn't have one, use [Supabase](../supabase/README.md).

## 1. Prepare the keys

1. Create an app and a keyset in the [PubNub Admin Portal](https://admin.pubnub.com).
2. Turn on these keyset features:

| Feature | What it's for |
|---|---|
| **Access Manager** | Required. Keeps each visitor in their own chat |
| **Message Persistence** | Chat history |
| **Presence** | Shows which visitors are online, in the phone app and the web inbox |
| **App Context** | Saves the phones to notify |
| **Stream Controller**, with **Wildcard Subscribe** | Push notifications |

3. Copy the publish, subscribe and secret keys.
4. Create an **admin key**, the password for your inbox. Make it long and random, for example with `openssl rand -hex 32`.

Save all four as environment variables on your server.

## 2. Add the server endpoints

Each handler takes a standard `Request` and returns a `Response`, so it fits Astro, Next.js, Hono, and Netlify or Vercel functions.

```ts
import { createAdminTokenHandler, createVisitorTokenHandler } from 'wireweb-chat/pubnub/server';

const keys = {
  publishKey: process.env.PUBNUB_PUBLISH_KEY!,
  subscribeKey: process.env.PUBNUB_SUBSCRIBE_KEY!,
  secretKey: process.env.PUBNUB_SECRET_KEY!,
};

// POST /api/pubnub-token: starts a visitor's chat
export const visitorToken = createVisitorTokenHandler(keys);

// GET and OPTIONS /api/admin-token: signs you in to the inbox
export const adminToken = createAdminTokenHandler({ ...keys, adminKey: process.env.CHAT_ADMIN_KEY! });
```

Connect each one to its address the way your framework does it. In Next.js, for example, `app/api/admin-token/route.ts` would have `export const GET = adminToken; export const OPTIONS = adminToken;`.

**Limit how often they can be called.** Both addresses are public, and nothing is limited by default. Use your host's rate limiting (10 requests a minute per IP address is a good start), or pass `allowRequest`:

```ts
createAdminTokenHandler({ ...keys, adminKey, allowRequest: (request) => myLimiter.check(request) });
```

## 3. Add the chat bubble

```html
<chat-widget id="chat" position="right" heading="My Shop"></chat-widget>

<script type="module">
  import 'wireweb-chat';
  import { PubNubVisitorConnection } from 'wireweb-chat/pubnub';

  new PubNubVisitorConnection({ tokenEndpoint: '/api/pubnub-token' }).attach(document.getElementById('chat'));
</script>
```

## 4. Add the web inbox (optional)

Create a page, for example `/chat-admin`, and sign in there with your admin key:

```html
<admin-app brand="My Shop"></admin-app>

<script type="module">
  import 'wireweb-chat/admin';
  import { PubNubAdminTransport } from 'wireweb-chat/pubnub';

  document.querySelector('admin-app').transport = new PubNubAdminTransport({ tokenEndpoint: '/api/admin-token' });
</script>
```

## 5. Connect the phone app

> The phone app is still in review by Google, so it isn't on Google Play yet. Until it is, use the web inbox and come back to this step later.

1. In the app, open **Settings** and choose **PubNub** under **Chat Service**.
2. **Token URL:** the full address of your endpoint, for example `https://example.com/api/admin-token`. It must start with `https://`.
3. **Admin Key:** the one from step 1.
4. Sign in. You stay signed in until you sign out or change the admin key.

Then [turn on push notifications](../pubnub-functions/README.md).

## 6. Add a bot that answers for you (optional)

It replies until you step in, then stays out of that chat for 30 minutes. Questions it can't answer are left to you. It needs a Google Gemini API key and one more endpoint, called with `POST`:

```ts
import { createGeminiAnswerer } from 'wireweb-chat/gemini';
import { createPubNubAgentHandler } from 'wireweb-chat/pubnub/server';

// POST /api/agent-reply
export const agentReply = createPubNubAgentHandler({
  ...keys,
  agentName: 'Ana',
  answer: createGeminiAnswerer({
    apiKey: process.env.GEMINI_API_KEY!,
    system: 'You answer questions for My Shop. We open Monday to Friday, 9:00 to 18:00.',
  }),
});
```

`system` is everything the bot knows. It can also be a function that builds the text for each answer, for example from your own documents. Limit this endpoint too, since each answer uses your Gemini quota.

Then tell the chat bubble about it:

```ts
new PubNubVisitorConnection({ tokenEndpoint: '/api/pubnub-token', agentEndpoint: '/api/agent-reply' });
```

## If it doesn't work

| What you see | What to check |
|---|---|
| `Chat is not configured` or `Admin chat is not configured` | A key is missing from the server's environment variables |
| `Could not start chat` or `Could not grant admin token` | Access Manager is on, and the secret key belongs to the same keyset |
| `That admin key isn't valid` | The admin key matches the one on the server, without extra spaces |
| `That URL doesn't answer like a chat token endpoint` | The Token URL is the full address of the endpoint, not your home page |
| Old messages disappear | Message Persistence is on |
