import { afterEach, expect, test, vi } from 'vitest';

// @ts-ignore Vite's ?raw imports the file as text
import source from '../../../pubnub-functions/expo-push.js?raw';

// PubNub's servers provide `require`, so load the script with a stand-in for it.
const load = new Function('require', source.replace('export default', 'return'));
let modules: Record<string, unknown> = {};
const expoPush = load((name: string) => modules[name]) as (request: object) => Promise<unknown>;

const VISITOR = 'visitor-123e4567-e89b-42d3-a456-426614174000';
const CHANNEL = `chat.${VISITOR}`;

function setup({ tokens = 'ExponentPushToken[a],ExponentPushToken[b]', tickets = [{ status: 'ok' }, { status: 'ok' }] as object[] } = {}) {
  const setUUIDMetadata = vi.fn(async (_options: object) => ({}));
  const pubnub = {
    objects: {
      getUUIDMetadata: async () => ({ data: { custom: { expoPushTokens: tokens, other: 1 } } }),
      setUUIDMetadata,
    },
    fetchMessages: async () => ({
      channels: {
        'chat.requests': [
          { uuid: VISITOR, message: { channel: CHANNEL, name: 'Ana', email: 'ana@example.com', phone: '555' } },
          // Someone else announcing this chat
          { uuid: 'visitor-other', message: { channel: CHANNEL, email: 'fake@example.com' } },
        ],
      },
    }),
  };
  const fetch = vi.fn(async (_url: string, _options: { body: string }) => ({ body: JSON.stringify({ data: tickets }) }));
  modules = { pubnub, xhr: { fetch } };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  return { fetch, setUUIDMetadata, sent: () => JSON.parse(fetch.mock.calls[0]![1].body) };
}

const run = (over: object = {}) =>
  expoPush({ channels: [CHANNEL], params: { uuid: VISITOR }, message: { type: 'text', text: 'Hi', name: 'Ana' }, ok: () => 'ok', ...over });

afterEach(() => {
  vi.restoreAllMocks();
});

test('a visitor message notifies every phone, with what the app needs to open the chat', async () => {
  const { sent } = setup();
  expect(await run()).toBe('ok');
  expect(sent().map((p: { to: string }) => p.to)).toEqual(['ExponentPushToken[a]', 'ExponentPushToken[b]']);
  expect(sent()[0]).toMatchObject({
    title: 'Ana',
    body: 'Hi',
    data: { channel: CHANNEL, name: 'Ana', email: 'ana@example.com', phone: '555' },
  });
});

test('replies, announcements and other events do not notify', async () => {
  const { fetch } = setup();
  await run({ params: { uuid: 'admin' } });
  await run({ channels: ['chat.requests'] });
  await run({ message: { type: 'chat_started' } });
  expect(fetch).not.toHaveBeenCalled();
});

test('the sender is used when PubNub does not say who published', async () => {
  const { fetch } = setup();
  await run({ params: undefined, message: { type: 'text', text: 'Reply', sender: 'admin' } });
  expect(fetch).not.toHaveBeenCalled();
  await run({ params: undefined, message: { type: 'text', text: 'Hi', sender: VISITOR } });
  expect(fetch).toHaveBeenCalledOnce();
});

test('nothing is sent without phones', async () => {
  const { fetch } = setup({ tokens: '' });
  expect(await run()).toBe('ok');
  expect(fetch).not.toHaveBeenCalled();
});

test('long messages are shortened to fit in a push', async () => {
  const { sent } = setup();
  await run({ message: { type: 'text', text: '😀'.repeat(500), name: 'Ana' } });
  expect(Array.from(sent()[0].body)).toHaveLength(200);
});

test('phones that uninstalled the app are forgotten', async () => {
  const { setUUIDMetadata } = setup({ tickets: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'ok' }] });
  await run();
  expect(setUUIDMetadata).toHaveBeenCalledWith({
    uuid: 'admin',
    data: { custom: { expoPushTokens: 'ExponentPushToken[b]', other: 1 } },
  });
});
