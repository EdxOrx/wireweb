# Set up Supabase

Runs the chat on your own [Supabase](https://supabase.com) project. You can do everything here in the Supabase dashboard; the command line tool is optional. This folder has the two files you'll need:

| File | What it is |
|---|---|
| `migrations/20261202000000_chat.sql` | Tables, security rules, unread-count queries, visitor rate limits, push token registration and the Realtime broadcasts |
| `functions/chat-push/index.ts` | Edge Function that sends a push notification when a visitor writes |

## 1. Set up the Supabase project

1. Create a project on supabase.com.
2. **Authentication → Sign In / Providers:** enable **Allow anonymous sign-ins** (visitors use it from the widget).
3. **SQL Editor:** paste and run `migrations/20261202000000_chat.sql`. Run it once, on a project that doesn't have the chat tables yet.
   With the Supabase CLI instead: from the root of this repo, run `supabase link` and then `supabase db push`.
4. **Authentication → Users:** add a user for the admin (email + password), then make it an admin in the SQL Editor:
   ```sql
   insert into public.chat_admins (user_id)
   select id from auth.users where email = 'admin@example.com';
   ```

## 2. Add the chat bubble

[Install the library](../README.md#install-the-library), then add this to your website. The project URL and publishable key are under **Project Settings → API Keys**. Both are safe to publish; the service role key isn't.

```html
<chat-widget id="chat" position="right" heading="My Shop"></chat-widget>

<script type="module">
  import 'wireweb-chat';
  import { SupabaseVisitorConnection } from 'wireweb-chat/supabase';

  new SupabaseVisitorConnection({
    url: 'https://YOUR-PROJECT.supabase.co',
    key: 'YOUR_PUBLISHABLE_KEY',
  }).attach(document.getElementById('chat'));
</script>
```

Open your site and send a message. It should appear in **Table Editor → `chat_messages`**.

## 3. Add the web inbox (optional)

Create a page, for example `/chat-admin`, and sign in there with the admin's email and password. `displayName` is the name visitors see on your replies.

```html
<admin-app brand="My Shop"></admin-app>

<script type="module">
  import 'wireweb-chat/admin';
  import { SupabaseAdminTransport } from 'wireweb-chat/supabase';

  document.querySelector('admin-app').transport = new SupabaseAdminTransport({
    url: 'https://YOUR-PROJECT.supabase.co',
    key: 'YOUR_PUBLISHABLE_KEY',
    displayName: 'Ana',
  });
</script>
```

## 4. Connect the phone app

> The phone app is still in review by Google, so it isn't on Google Play yet. Until it is, use the web inbox and come back to this step later.

1. In the app, open **Settings** and choose **Supabase** under **Chat Service**.
2. Enter the project URL, the publishable key, and the admin's email and password.
3. Leave **Captcha Page URL** empty unless you [added a captcha](../docs/captcha.md).
4. Sign in, and allow notifications when the phone asks.

You stay signed in on that phone. The password isn't stored.

## 5. Turn on push notifications

Do this once per project. It works for every admin and every phone.

1. **Create the function.** Go to **Edge Functions → Deploy a new function → Via Editor**. Name it `chat-push`, replace the sample with all of `functions/chat-push/index.ts`, and deploy.
2. **Add the secret.** Create a long random text, for example with `openssl rand -hex 32`. In **Edge Functions → Secrets**, save it as `CHAT_PUSH_SECRET`. It stops visitors from triggering notifications themselves, and the function refuses every call without it.
3. **Create the webhook.** Go to **Database → Webhooks → Create a new hook**:
   - Table `chat_messages`, event **Insert** only
   - Type **Supabase Edge Functions**, method `POST`, function `chat-push`
   - Click **Add auth header with service key**
   - Add a header `x-chat-push-secret` with the same secret
4. **Try it.** Put the app in the background and send a message as a visitor.

With the command line tool, steps 1 and 2 are `supabase functions deploy chat-push` and `supabase secrets set CHAT_PUSH_SECRET=<secret>`.

Your own replies don't notify, and neither does the chat you have open on screen. Signing out, or switching to another chat service in the app, stops that phone's notifications.

### If no notification arrives

Look at the function's **Invocations** and **Logs**:

| What you see | What to check |
|---|---|
| No calls | The webhook's table, event and function |
| `401` | `x-chat-push-secret` matches `CHAT_PUSH_SECRET` exactly, and the auth header is there |
| `500`, `CHAT_PUSH_SECRET is not set` | The secret's name |
| `500`, `Could not load …` | The function can't read the tables. The whole SQL file from step 1 ran without errors |
| `200`, `no devices` | Reopen the app signed in as an admin, with notifications allowed |
| `200`, `ok` | Look for `Expo rejected a push` in the logs, and check the phone's notification settings |

## Add another admin

Create their user in **Authentication → Users**, then run the `chat_admins` SQL from step 1 with their email. Every admin can read and answer **all** chats. To take access away, delete their row from `chat_admins`.

## Good to know

- **Limits:** a visitor can start 5 conversations a day, and send 20 messages a minute in each one.
- **Online dot:** the phone app shows a green dot while the visitor has your website open. The web inbox doesn't show it with Supabase.
- **Spam:** anyone on your site can start a chat. If bots become a problem, [add a captcha](../docs/captcha.md).
- **Changing details:** visitors can't change their name, email or phone after starting a chat. The form tells them it couldn't be saved.
- **Missed messages:** if the phone loses its connection, a screen that stays open doesn't load what it missed. Leave the chat and open it again.
- **Free projects pause** after a period without activity, which stops the chat. Check Supabase's current limits if your site has little traffic.

## Without the library

To build your own chat bubble, use supabase-js with the publishable key:

1. Call `supabase.auth.signInAnonymously()` when the chat opens. The session stays in the browser, so returning visitors keep their conversation.
2. Insert into `chat_conversations` with `name`, `email` and `phone`.
3. Insert into `chat_messages` with `conversation_id` and `text`.
4. Listen on the private channel `chat:conversation:<conversation id>` for the `message` broadcast event to receive replies.

The database makes sure visitors can only read and write their own conversation.
