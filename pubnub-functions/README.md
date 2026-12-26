# Push notifications for PubNub

Do this after [setting up PubNub](../docs/pubnub.md).

`expo-push.js` is a PubNub Function that notifies the admin's phones when a visitor writes. Each PubNub account adds it once. There is nothing to set up in Firebase or Expo: the phone app, still in review by Google, already covers that.

## 1. Turn on the keyset features

In the [PubNub Admin Portal](https://admin.pubnub.com), open your keyset and enable:

- **App Context**: the phone app saves its push token there
- **Stream Controller**, with **Wildcard Subscribe**: lets one function cover every chat
- **Message Persistence**: chat history, and the visitor's email and phone in the notification

## 2. Create the function

1. Go to **Functions → Create package → Configure your own**. Name it, for example `chat-push`, and click **Next**.
2. Name the function `expo-push`, choose the event type **After Publish or Fire**, and set the channel to `chat.*`.
3. Click **Create package**, then **Edit code**. Replace the sample with all of `expo-push.js` and click **Save**.
4. Click **Deploy** on the revision, add your keyset and confirm. It needs no secrets.

## 3. Try it

1. In the phone app, allow notifications and sign in to PubNub in **Settings**. That saves the phone's push token.
2. Put the app in the background and send a message as a visitor.

If nothing arrives, look at the function's logs:

| Log | What to check |
| --- | --- |
| Nothing | The function is deployed to the right keyset, its channel is `chat.*`, and Wildcard Subscribe is on |
| `Skipped, not a visitor message` | Normal for your replies, the AI agent's and new chat announcements |
| `No phones to notify` | Reopen the app signed in to PubNub, with notifications allowed |
| `Could not send the notification` | The rest of the line says why, for example App Context being off |
| `Expo rejected a push` | The rest of the line has Expo's reason |

Replies from the admin and the AI agent never notify. Signing out, or switching to another chat service in the app, stops that phone's notifications.
