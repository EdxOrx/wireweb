import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ChatMessageData, ChatWidget } from '../../components/index.js';
import { SupabaseAdminTransport } from './admin-transport.js';
import { SupabaseVisitorConnection } from './visitor.js';

interface Query {
  table: string;
  calls: Record<string, any[]>;
}
type Result = { data?: unknown; error?: unknown; status?: number };

const fake = vi.hoisted(() => ({
  queries: [] as any[],
  signIns: [] as any[],
  answer: (_query: any): any => ({ data: [] }),
  isAdmin: true,
  userId: 'u1' as string | undefined,
  channels: [] as { topic: string; status?: (status: string, err?: Error) => void; tracked: unknown[]; removed: boolean }[],
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    const createChannel = (topic: string) => {
      const channel: any = {
        topic,
        tracked: [],
        removed: false,
        on: () => channel,
        subscribe: (status: any) => ((channel.status = status), channel),
        track: async (payload: unknown) => channel.tracked.push(payload),
      };
      fake.channels.push(channel);
      return channel;
    };
    return {
      auth: {
        getSession: async () => ({ data: { session: fake.userId ? { user: { id: fake.userId } } : null }, error: null }),
        signInAnonymously: async () => ({ data: { session: { user: { id: (fake.userId = 'anon') } } }, error: null }),
        signInWithPassword: async (credentials: any) => {
          fake.signIns.push(credentials);
          return credentials.password === 'right'
            ? { data: { user: { id: 'u1' } }, error: null }
            : { data: { user: null }, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } };
        },
        signOut: async () => ({}),
      },
      realtime: { setAuth: async () => {} },
      channel: createChannel,
      removeChannel: async (channel: any) => void (channel.removed = true),
      rpc: async () => ({ data: fake.isAdmin, error: null }),
      from: (table: string) => {
        const query: Query = { table, calls: {} };
        fake.queries.push(query);
        const builder: any = new Proxy({}, {
          get: (_target, name: string) => {
            if (name !== 'then') return (...args: unknown[]) => ((query.calls[name] = args), builder);
            return (resolve: (r: unknown) => void) => resolve({ data: null, error: null, status: 200, ...fake.answer(query) });
          },
        });
        return builder;
      },
    };
  },
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n: number, conversation: number, created_at = '2026-01-01T00:00:00.123456+00:00') => ({
  id: id(n), conversation_id: id(conversation), sender_id: 'v', from_admin: false, sender_name: 'V', text: `m${n}`, created_at,
});
const answerWith = (answer: (query: Query) => Result) => void (fake.answer = answer);

beforeEach(() => {
  Object.assign(fake, { channels: [], queries: [], signIns: [], answer: () => ({ data: [] }), isAdmin: true, userId: 'u1' });
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function adminTransport() {
  const transport = new SupabaseAdminTransport({ url: 'https://x.test', key: 'k' });
  await transport.resume({ userId: 'u1' });
  const onConnection = vi.fn();
  transport.on('connection', onConnection);
  return { transport, onConnection };
}

test('the admin signs in with the email and password they typed', async () => {
  const transport = new SupabaseAdminTransport({ url: 'https://x.test', key: 'k', displayName: 'Ana' });
  expect(transport).toMatchObject({ signInWith: 'email', displayName: 'Ana' });
  await expect(transport.signIn({ name: '', email: 'a@x.com', key: 'wrong' })).rejects.toThrow('Wrong email or password.');
  await expect(transport.signIn({ name: '', email: 'a@x.com', key: 'right' })).resolves.toEqual({ userId: 'u1' });
  expect(fake.signIns[1]).toMatchObject({ email: 'a@x.com', password: 'right' });
});

test('many conversations load in a few queries', async () => {
  const { transport } = await adminTransport();
  answerWith(({ calls }) => ({ data: calls.in[1].map((c: string) => ({ id: c, chat_messages: c === id(1) ? [row(900, 1)] : [] })) }));
  const messages = await transport.history(Array.from({ length: 120 }, (_, i) => id(i)), 25);
  expect(messages.map((m) => m.text)).toEqual(['m900']);
  expect(fake.queries).toHaveLength(3);
  expect(fake.queries[0].calls.limit).toEqual([25, { referencedTable: 'chat_messages' }]);
});

test('without a foreign key it asks conversation by conversation', async () => {
  const { transport } = await adminTransport();
  answerWith(({ table, calls }) =>
    table === 'chat_conversations'
      ? { error: { code: 'PGRST200', message: 'no relationship' }, status: 400 }
      : { data: calls.eq[1] === id(1) ? [row(901, 1)] : [row(902, 2)] },
  );
  expect((await transport.history([id(1), id(2)], 25)).map((m) => m.text).sort()).toEqual(['m901', 'm902']);
});

test('catching up reads only new messages, page by page', async () => {
  const { transport } = await adminTransport();
  const pages = [[row(1, 1), row(2, 9)], [row(3, 1)], []];
  answerWith(() => ({ data: pages.shift() }));
  const since = Date.parse('2026-01-01T00:00:10Z');
  expect((await transport.history([id(1)], 25, since)).map((m) => m.text)).toEqual(['m1', 'm3']);
  expect(fake.queries.map((q) => q.calls.range[0])).toEqual([0, 2, 3]);
  expect(fake.queries[0].calls.gte).toEqual(['created_at', '2026-01-01T00:00:00.000Z']);
});

test('failed queries throw; only a rejected session signs the admin out', async () => {
  const { transport, onConnection } = await adminTransport();
  answerWith(() => ({ error: { message: 'fetch failed' }, status: 0 }));
  await expect(transport.recentVisitors()).rejects.toThrow('fetch failed');
  await expect(transport.history([id(1)], 25)).rejects.toThrow('fetch failed');
  expect(onConnection).not.toHaveBeenCalled();
  answerWith(() => ({ error: { message: 'JWT expired' }, status: 401 }));
  await expect(transport.recentVisitors()).rejects.toThrow('JWT expired');
  expect(onConnection).toHaveBeenCalledWith({ state: 'denied' });
});

test('an empty inbox is only trusted from an admin', async () => {
  const { transport, onConnection } = await adminTransport();
  expect(await transport.recentVisitors()).toEqual([]);
  expect(onConnection).not.toHaveBeenCalled();
  fake.isAdmin = false;
  await transport.recentVisitors();
  expect(onConnection).toHaveBeenCalledWith({ state: 'denied' });
});

test('the widget registers and sends, and reports details that were not saved', async () => {
  fake.userId = undefined;
  let updated: unknown[] = [];
  answerWith(({ table, calls }) => {
    if (calls.update) return { data: updated };
    if (calls.insert) return { data: { id: table === 'chat_conversations' ? id(1) : calls.insert[0].id } };
    return { data: [] };
  });
  const widget = Object.assign(new EventTarget(), {
    open: true,
    user: null,
    messages: [] as ChatMessageData[],
    registerHandler: undefined as undefined | ((values: unknown) => Promise<unknown>),
    addMessage() {},
    updateMessage(messageId: string, patch: Partial<ChatMessageData>) {
      widget.messages = widget.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m));
    },
  });
  const detach = new SupabaseVisitorConnection({ url: 'https://x.test', key: 'k' }).attach(widget as unknown as ChatWidget);
  const values = { name: 'Vi', email: 'v@x.com', phone: '1' };
  expect(await widget.registerHandler!(values)).toEqual({ id: 'anon', ...values });

  await expect(widget.registerHandler!({ ...values, name: 'New' })).rejects.toThrow('Could not save your details');
  updated = [{ id: id(1) }];
  expect(await widget.registerHandler!({ ...values, name: 'New' })).toMatchObject({ name: 'New' });

  const sent: ChatMessageData = { id: id(7), authorId: 'anon', author: 'New', text: 'hi', ts: 1, status: 'sending' };
  widget.messages = [sent];
  widget.dispatchEvent(new CustomEvent('chat-send', { detail: sent }));
  await vi.waitFor(() => expect(widget.messages[0].status).toBe('sent'));
  detach();
  expect(widget.registerHandler).toBeUndefined();
});

test('a visitor shows as online on their own channel, and stops trying without the SQL rule', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.setItem('supabase-chat-session', JSON.stringify({ conversationId: id(1), userId: 'u1', name: 'V', email: '', phone: '' }));
  const widget = Object.assign(new EventTarget(), { messages: [], user: null }) as unknown as ChatWidget;
  const detach = new SupabaseVisitorConnection({ url: 'https://x.test', key: 'k' }).attach(widget);
  await vi.waitFor(() => expect(fake.channels).toHaveLength(2));
  const [messages, presence] = fake.channels as [(typeof fake.channels)[0], (typeof fake.channels)[0]];
  expect(presence.topic).toBe(`chat:presence:${id(1)}`);

  // Again after a reconnection
  presence.status!('SUBSCRIBED');
  presence.status!('SUBSCRIBED');
  expect(presence.tracked).toHaveLength(2);

  presence.status!('CHANNEL_ERROR', new Error('You do not have permissions to read from this Channel topic'));
  await vi.waitFor(() => expect(presence.removed).toBe(true));
  expect(messages.removed).toBe(false);
  detach();
  await vi.waitFor(() => expect(messages.removed).toBe(true));
});
