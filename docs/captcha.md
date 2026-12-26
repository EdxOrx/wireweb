# Captcha

Stops bots from starting chats and guessing passwords. It's optional, and only used with **Supabase**. It uses [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/), which stays invisible unless Cloudflare wants the visitor to interact.

Once it's on, Supabase requires it for **every** sign-in: visitors, the web inbox and the phone app. Do steps 1 to 3 before turning it on in step 4.

## 1. Create the Turnstile widget

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **Turnstile** and add a widget.
2. Add the hostnames that will use it, without `https://` or a path: your site (`example.com`), and `localhost` for testing.
3. Copy the **site key** (public) and the **secret key**.

## 2. Add it to your website

Pass it to the chat bubble, and to the web inbox if you have one:

```ts
import { TurnstileCaptcha } from 'wireweb-chat/captcha';

const captcha = new TurnstileCaptcha({ siteKey: 'YOUR_SITE_KEY' });

new SupabaseVisitorConnection({ url, key, captcha }).attach(widget);
app.transport = new SupabaseAdminTransport({ url, key, displayName, captcha });
```

## 3. Add a page for the phone app

A captcha only runs in a browser, so the phone app opens a page of your website for it. Create one, for example at `/chat-captcha`, with this script:

```ts
import { sendCaptchaToApp, TurnstileCaptcha } from 'wireweb-chat/captcha';

sendCaptchaToApp(new TurnstileCaptcha({ siteKey: 'YOUR_SITE_KEY' }));
```

Publish the site. In the phone app, enter the page's full address as **Captcha Page URL**, for example `https://example.com/chat-captcha`. It must start with `https://`.

## 4. Turn it on in Supabase

In **Authentication → Attack Protection**, enable captcha protection, choose **Turnstile** and paste the **secret key**.

Then start a chat as a visitor, and sign in from the phone app.

## If it doesn't work

| Message | What to do |
|---|---|
| `The captcha isn't allowed on …` (110200) | Add that hostname to the widget in Cloudflare, then wait a minute |
| `The captcha check failed` with 110100, 110110 or 400020 | The site key is wrong |
| `The captcha check failed` with a number starting with 300 or 600 | Cloudflare couldn't verify the device. Turn off any VPN and update the browser, or Android System WebView on a phone |
| `Couldn't load the captcha page` | Open the address in the phone's browser and check that the page exists |
| `Captcha Page URL must start with https://` | Enter the full address of your published site, starting with `https://` |
| `This project requires a captcha` | The Captcha Page URL is empty in the app, or the secret key in Supabase belongs to another widget |
