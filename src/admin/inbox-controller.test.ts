import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InboxController } from './inbox-controller.js';
import { Emitter } from './transports/emitter.js';
import type { AdminTransport, VisitorInfo, WireMessage } from './types.js';

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

/** Like PubNub's timetokens, `seq` isn't in milliseconds. */
const TICKS = 10_000;
const NOW = 1_800_000_000_000;

const visitor = (channel: string, email: string, startedAt = NOW - 60_000): VisitorInfo => ({
  visitorId: channel, channel, name: email, email, phone: '1', startedAt,
});
const message = (id: string, channel: string, ms: number, authorId = channel): WireMessage => ({
  id, channel, authorId, author: authorId, text: id, ts: ms, seq: ms * TICKS,
});

function setup({ recent = [] as VisitorInfo[], stored = [] as WireMessage[] } = {}) {
  const events = new Emitter();
  const transport = {
    adminId: 'admin',
    signIn: vi.fn(async () => ({})),
    resume: vi.fn(async () => {}),
    signOut: vi.fn(),
    recentVisitors: vi.fn(async () => recent),
    history: vi.fn(async (channels: string[], _perChannel: number, _since?: number) => stored.filter((m) => channels.includes(m.channel))),
    watch: vi.fn(),
    send: vi.fn(async (channel: string, m: { id: string; text: string; author: string }): Promise<WireMessage> => ({
      ...message(m.id, channel, Date.now(), 'admin'), text: m.text, status: 'sent',
    })),
    setTyping: vi.fn(),
    markSeen: vi.fn(),
    on: ((type, listener) => events.on(type, listener)) as AdminTransport['on'],
  };
  const inbox = new InboxController({ addController() {}, requestUpdate() {} } as never);
  inbox.onNotify = vi.fn();
  inbox.setTransport(transport);
  return { inbox, transport, events, recent, stored, signIn: () => inbox.signIn({ name: 'Ana', key: 'k' }) };
}

test('signing in with an email never shows it to visitors', async () => {
  const { inbox, transport } = setup();
  await inbox.signIn({ name: '', email: 'a@x.com', key: 'k' });
  expect(inbox.me.name).toBe('Agent');
  expect(inbox.prefs.email).toBe('a@x.com');
  Object.assign(transport, { displayName: 'Ana' });
  await inbox.signIn({ name: '', email: 'a@x.com', key: 'k' });
  expect(inbox.me.name).toBe('Ana');
});

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a reply being sent stays last, and is not "seen" before the visitor sees it', async () => {
  const { inbox, events, signIn } = setup({ recent: [visitor('c1', 'a@x.com')], stored: [message('hi', 'c1', NOW - 5000)] });
  await signIn();
  await inbox.select('email:a@x.com');
  events.emit('seen', { channel: 'c1', seq: (NOW - 4000) * TICKS });

  const sending = inbox.send('reply');
  expect(inbox.active!.messages.map((m) => [m.text, m.status])).toEqual([['hi', undefined], ['reply', 'sending']]);
  await sending;
  expect(inbox.active!.messages.at(-1)).toMatchObject({ text: 'reply', status: 'sent' });
  events.emit('seen', { channel: 'c1', seq: (NOW + 1) * TICKS });
  expect(inbox.active!.messages.at(-1)!.status).toBe('seen');
});

test('a reply that fails stays in place as failed', async () => {
  const { inbox, transport, events, signIn } = setup({ recent: [visitor('c1', 'a@x.com')], stored: [message('hi', 'c1', NOW - 5000)] });
  await signIn();
  await inbox.select('email:a@x.com');
  events.emit('seen', { channel: 'c1', seq: (NOW - 4000) * TICKS });
  transport.send.mockRejectedValueOnce(new Error('offline'));
  await inbox.send('reply');
  expect(inbox.active!.messages.map((m) => [m.text, m.status])).toEqual([['hi', undefined], ['reply', 'failed']]);
});

test('reconnecting keeps the open chat when its visitor changed email earlier', async () => {
  const { inbox, transport, events, signIn } = setup({
    recent: [visitor('other', 'a@x.com', NOW - 90_000), visitor('c1', 'a@x.com'), visitor('c1', 'b@x.com')],
  });
  await signIn();
  await inbox.select('email:b@x.com');
  events.emit('connection', { state: 'connected' });
  await settle();
  expect(inbox.active).toMatchObject({ id: 'email:b@x.com', channel: 'c1' });
  await inbox.send('private');
  expect(transport.send.mock.calls[0][0]).toBe('c1');
});

test('the open chat is followed when its visitor changes email, even if others share the old one', async () => {
  const { inbox, events, signIn } = setup({ recent: [visitor('other', 'a@x.com', NOW - 90_000), visitor('c1', 'a@x.com')] });
  await signIn();
  await inbox.select('email:a@x.com');
  events.emit('visitor', visitor('c1', 'b@x.com'));
  expect(inbox.active).toMatchObject({ id: 'email:b@x.com', channel: 'c1' });
  expect(inbox.list.map((c) => c.channel).sort()).toEqual(['c1', 'other']);
});

test("a message can't replace someone else's by reusing its id", async () => {
  const { inbox, events, signIn } = setup({ recent: [visitor('c1', 'a@x.com')], stored: [message('m1', 'c1', NOW - 5000, 'admin')] });
  await signIn();
  events.emit('message', { ...message('m1', 'c1', NOW, 'c1'), text: 'forged' });
  expect(inbox.list[0].messages).toMatchObject([{ text: 'm1', authorId: 'admin' }]);
});

test('a failed load opens the inbox, says so, and is retried', async () => {
  const { inbox, transport, signIn } = setup({ recent: [visitor('c1', 'a@x.com')], stored: [message('hi', 'c1', NOW - 5000)] });
  transport.recentVisitors.mockRejectedValueOnce(new Error('offline'));
  await signIn();
  expect(inbox.phase).toBe('ready');
  expect(inbox.list).toHaveLength(0);
  expect(inbox.onNotify).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5000);
  expect(inbox.list[0].messages).toHaveLength(1);
});

test('a chat whose full history failed to load tries again when reopened', async () => {
  const { inbox, transport, signIn } = setup({ recent: [visitor('c1', 'a@x.com')] });
  await signIn();
  transport.history.mockRejectedValueOnce(new Error('offline'));
  await inbox.select('email:a@x.com');
  const calls = transport.history.mock.calls.length;
  await inbox.select('email:a@x.com');
  expect(transport.history).toHaveBeenCalledTimes(calls + 1);
});

test('signing out stops the retries', async () => {
  const { inbox, transport, signIn } = setup();
  transport.recentVisitors.mockRejectedValue(new Error('offline'));
  await signIn();
  inbox.signOut();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(transport.recentVisitors).toHaveBeenCalledOnce();
});

test('catching up asks only for what is new, and for everything in chats it had not seen', async () => {
  const newest = message('hi', 'c1', NOW - 5000);
  const { transport, events, recent, stored, inbox, signIn } = setup({ recent: [visitor('c1', 'a@x.com')], stored: [newest] });
  await signIn();
  // A live message must not move the starting point: others may have been missed before it.
  events.emit('message', message('live', 'c1', NOW - 1000));
  recent.push(visitor('c2', 'b@x.com'));
  stored.push(message('missed', 'c1', NOW - 3000), message('old', 'c2', NOW - 9000));
  transport.history.mockClear();
  events.emit('connection', { state: 'connected' });
  await settle();
  expect(transport.history.mock.calls).toEqual([[['c1'], 25, newest.seq], [['c2'], 25]]);
  expect(inbox.list.find((c) => c.channel === 'c1')!.messages.map((m) => m.id)).toEqual(['hi', 'missed', 'live']);
});
