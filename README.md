# wireweb

A live chat for your website, with an inbox for answering visitors from the browser or from your phone. You run it on your own accounts, so your conversations stay with you.

| Part | What it is |
|---|---|
| **Chat bubble** | `<chat-widget>`, the chat your visitors see on your website |
| **Web inbox** | `<admin-app>`, a page where you read and answer chats |
| **Phone app** | The same inbox on your phone, with push notifications. **Still in review by Google**, so you can't install it from Google Play yet. Not built from this repo |
| **Chat service** | Stores and delivers the messages: your own Supabase or PubNub account |

## 1. Choose a chat service

| | Supabase | PubNub |
|---|---|---|
| Needs code on your server | No | Yes, two small endpoints |
| Bot that answers for you | Not included | Included, with Google Gemini |
| Shows typing and "seen" | No | Yes, in the web inbox |
| Shows who is online | In the phone app | In the phone app and the web inbox |
| You sign in with | Email and password | One admin key |
| More than one admin | Yes, each with their own login | They share the admin key |

**If you're not sure, choose Supabase.** It works on any website, because it needs no server of your own.

## 2. Set it up

Follow the guides in this order:

**Supabase**
1. [Set up Supabase](supabase/README.md): the project, the admin, push notifications, the chat bubble and the phone app
2. [Add a captcha](docs/captcha.md): optional, stops bots from starting chats

**PubNub**
1. [Set up PubNub](docs/pubnub.md): the keys, the server endpoints, the chat bubble and the phone app
2. [Turn on push notifications](pubnub-functions/README.md)

You don't need a Firebase or Expo account for push notifications. The phone app already includes that part.

## Install the library

Your website needs a build tool that handles npm packages, such as Astro, Next.js or Vite. The library isn't on npm yet, so build it from this repo with [Bun](https://bun.sh):

```sh
# In this repo
bun install
bun run build:lib
bun link

# In your website
bun link wireweb
bun add @supabase/supabase-js   # for Supabase
bun add pubnub                  # for PubNub
```

After changing or updating this repo, run `bun run build:lib` again.

The link only exists on your computer. If your website is built somewhere else, such as Netlify or Vercel, that build also has to get this repo, run `build:lib` and link it.

| Import | What it has |
|---|---|
| `wireweb` | The chat bubble |
| `wireweb/admin` | The web inbox |
| `wireweb/supabase` | Connects both to Supabase |
| `wireweb/pubnub` | Connects both to PubNub |
| `wireweb/pubnub/server` | The PubNub endpoints for your server |
| `wireweb/captcha` | Cloudflare Turnstile, and the captcha page for the phone app |
| `wireweb/gemini` | Bot answers from Google Gemini (server only) |

## Change how it looks

```html
<chat-widget
  position="right"
  theme="auto"
  heading="My Shop"
  subtitle="We usually reply in a few minutes"
  primary="#0066ff"
  primary-dark="#66a3ff"
></chat-widget>
```

| Attribute | What it does | Default |
|---|---|---|
| `position` | `left` or `right` | `left` |
| `theme` | `auto`, `light` or `dark` | `auto` |
| `heading`, `subtitle` | Text at the top of the chat | `Support`, `We usually reply in a few minutes` |
| `mark` | Logo letter | First letter of `heading` |
| `notice` | Note at the start of the conversation | None |
| `placeholder` | Text in the empty message box | `Write a message…` |
| `primary`, `primary-dark` | Your brand color in light and dark mode | |

`<admin-app>` takes `theme`, `primary` and `primary-dark` too, and `brand` for its title.

## Translate the chat

The chat is in English. Set `strings` to change any of its texts, and `locale` for how times are written:

```js
const chat = document.querySelector('chat-widget');
chat.locale = 'es-ES';
chat.strings = {
  heading: 'Soporte',
  registerHeading: '¡Hola! Cuéntanos quién eres',
  send: 'Enviar',
  typing: (name) => (name ? `${name} está escribiendo` : 'Escribiendo'),
};
```

Texts you leave out stay in English. [strings.ts](src/components/shared/strings.ts) lists them all, and the `ChatStrings` type checks them in TypeScript. If you also set `heading`, `subtitle`, `placeholder`, `labels` or `placeholders` on the chat, those win.

Without `locale`, times follow the visitor's browser. Error messages from Supabase, PubNub and the captcha are still in English, and so is the web inbox.

## Keep these secret

| Safe in your website's code | Never in your website's code |
|---|---|
| Supabase project URL and publishable key | Supabase service role or secret key |
| Turnstile site key | Turnstile secret key |
| PubNub publish and subscribe keys | PubNub secret key |
| | The PubNub admin key, `CHAT_PUSH_SECRET` and the Gemini API key |

## Working on this repo

```sh
bun run dev                          # demo pages
bun run storybook                    # components one by one
bunx vitest run --project unit       # unit tests
```
