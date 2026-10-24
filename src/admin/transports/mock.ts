import { Emitter } from './emitter.js';
import { uid } from '../../components/shared/utils.js';
import type { AdminCredentials, AdminSession, AdminTransport, VisitorInfo, WireMessage } from '../types.js';

/**
 * In-memory transport for Storybook, tests and demos. Seeds a few
 * conversations, and visitors "type", read your replies and send new
 * messages on a timer. Any key works except `wrong`.
 */

const ADMIN_ID = 'admin';
const minutesAgo = (m: number) => Date.now() - m * 60_000;

interface Seed {
  visitor: Omit<VisitorInfo, 'startedAt'>;
  online: boolean;
  messages: [from: 'in' | 'out', text: string, minutesAgo: number][];
}

const SEEDS: Seed[] = [
  {
    visitor: { visitorId: 'v-maria', channel: 'chat.v-maria', name: 'María González', email: 'maria.g@gmail.com', phone: '+1 (555) 201-4410' },
    online: true,
    messages: [
      ['in', "Hola! I'm looking at the Pro plan. Does it include more than 3 team members?", 14],
      ['in', 'Also, is there a discount if we pay yearly?', 12],
    ],
  },
  {
    visitor: { visitorId: 'v-james', channel: 'chat.v-james', name: 'James Whitaker', email: 'j.whitaker@outlook.com', phone: '+1 (555) 318-0021' },
    online: true,
    messages: [['in', "My card keeps getting declined at checkout. I've tried two different cards.", 31]],
  },
  {
    visitor: { visitorId: 'v-lucia', channel: 'chat.v-lucia', name: 'Lucía Herrera', email: 'lucia@herreradesign.mx', phone: '+1 (555) 774-9012' },
    online: false,
    messages: [
      ['in', 'Where can I find my API key?', 95],
      ['out', 'Hi Lucía! Go to Settings → Developers → API keys. You can create a new key there.', 90],
      ['in', 'Found it, thank you!', 88],
    ],
  },
  {
    visitor: { visitorId: 'v-ahmed', channel: 'chat.v-ahmed', name: 'Ahmed Rahman', email: 'ahmed.r@proton.me', phone: '+1 (555) 460-3387' },
    online: false,
    messages: [['in', 'Do you ship to Canada?', 140]],
  },
  {
    visitor: { visitorId: 'v-sofia', channel: 'chat.v-sofia', name: 'Sofía Ramírez', email: 'sofia.ramirez@yahoo.com', phone: '+1 (555) 902-1175' },
    online: false,
    messages: [
      ['in', 'I need to change the shipping address on order #48213.', 300],
      ['out', "Sure, what's the new address?", 296],
      ['in', '221B Baker Street, Springfield, IL 62701', 294],
      ['out', "Done — the order now ships to 221B Baker Street. You'll get a new confirmation email.", 291],
    ],
  },
  {
    visitor: { visitorId: 'v-tom', channel: 'chat.v-tom', name: 'Tom Becker', email: 'tom@beckerco.de', phone: '+1 (555) 633-8840' },
    online: false,
    messages: [
      ['in', 'Can I export my chat history to CSV?', 60 * 26],
      ['out', 'Yes, from Reports → Export. Pick the date range and choose CSV.', 60 * 26 - 3],
    ],
  },
  {
    visitor: { visitorId: 'v-vale', channel: 'chat.v-vale', name: 'Valentina Cruz', email: 'vale.cruz@gmail.com', phone: '+1 (555) 145-6672' },
    online: false,
    messages: [['in', 'Love the new update! Just wanted to say thanks 🙌', 60 * 50]],
  },
];

const INCOMING: [visitorId: string, text: string][] = [
  ['v-ahmed', 'Hello? Just checking if anyone is there.'],
  ['v-tom', 'One more question: can the CSV include visitor emails?'],
  ['v-james', "Update: it worked with PayPal, but I'd still like to know why the card failed."],
  ['v-vale', 'Also, are you hiring? 😄'],
];

export interface MockTransportOptions {
  /** Ms between simulated visitor messages; 0 turns the simulation off. */
  interval?: number;
  /** Network delay for sign-in and sends, in ms. */
  latency?: number;
}

export class MockAdminTransport implements AdminTransport {
  readonly adminId = ADMIN_ID;

  private events = new Emitter();
  private visitors: VisitorInfo[] = [];
  private messages: WireMessage[] = [];
  private online = new Map<string, boolean>();
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private options: MockTransportOptions = {}) {
    for (const seed of SEEDS) {
      const startedAt = minutesAgo(Math.max(...seed.messages.map((m) => m[2])) + 1);
      this.visitors.push({ ...seed.visitor, startedAt });
      this.online.set(seed.visitor.channel, seed.online);
      for (const [from, text, ago] of seed.messages) {
        const ts = minutesAgo(ago);
        this.messages.push(this.wire(seed.visitor.channel, from === 'out' ? ADMIN_ID : seed.visitor.visitorId, from === 'out' ? 'Agent' : seed.visitor.name, text, ts));
      }
    }
  }

  on: AdminTransport['on'] = (type, listener) => this.events.on(type, listener);

  async signIn({ key }: AdminCredentials) {
    await this.delay();
    if (key === 'wrong') throw new Error("That admin key isn't valid.");
    await this.resume();
    return { mock: true, expiresAt: Date.now() + 86_400_000 } as AdminSession;
  }

  async resume() {
    this.signOut();
    this.events.emit('connection', { state: 'connected' });
    if (this.options.interval !== 0) this.simulate(this.options.interval ?? 20_000);
  }

  signOut() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  async recentVisitors() {
    return [...this.visitors];
  }

  async history(channels: string[]) {
    return this.messages.filter((m) => channels.includes(m.channel));
  }

  watch(channels: string[]) {
    for (const channel of channels) this.events.emit('presence', { channel, online: this.online.get(channel) ?? false });
  }

  async send(channel: string, { id, text, author }: { id: string; text: string; author: string }) {
    await this.delay();
    const message = { ...this.wire(channel, ADMIN_ID, author, text, Date.now()), id, status: 'sent' as const };
    this.messages.push(message);
    this.events.emit('message', message);
    // Online visitors read the reply shortly after.
    if (this.online.get(channel)) this.later(1500, () => this.events.emit('seen', { channel, seq: message.seq }));
    return message;
  }

  setTyping() {}

  markSeen() {}

  private simulate(interval: number) {
    INCOMING.forEach(([visitorId, text], i) => {
      const visitor = this.visitors.find((v) => v.visitorId === visitorId)!;
      const at = interval * (i + 1);
      this.later(at - 2500, () => this.events.emit('typing', { channel: visitor.channel, typing: true }));
      this.later(at, () => {
        this.events.emit('typing', { channel: visitor.channel, typing: false });
        const message = this.wire(visitor.channel, visitor.visitorId, visitor.name, text, Date.now());
        this.messages.push(message);
        this.events.emit('message', message);
      });
    });
    // A brand new visitor starts a chat.
    this.later(interval * 1.5, () => {
      const visitor: VisitorInfo = {
        visitorId: `v-${uid().slice(0, 8)}`,
        channel: '',
        name: 'John Doe',
        email: 'john@example.com',
        phone: '+1 (555) 123-4567',
        startedAt: Date.now(),
      };
      visitor.channel = `chat.${visitor.visitorId}`;
      this.visitors.push(visitor);
      this.online.set(visitor.channel, true);
      this.events.emit('visitor', visitor);
      this.later(800, () => {
        const message = this.wire(visitor.channel, visitor.visitorId, visitor.name, 'Hi! Is anyone available to help with my order?', Date.now());
        this.messages.push(message);
        this.events.emit('message', message);
      });
    });
  }

  private wire(channel: string, authorId: string, author: string, text: string, ts: number): WireMessage {
    const seq = ts;
    return { id: String(seq), channel, authorId, author, text, ts, seq, status: authorId === ADMIN_ID ? 'sent' : undefined };
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(fn, Math.max(0, ms)));
  }

  private delay() {
    return new Promise((resolve) => setTimeout(resolve, this.options.latency ?? 300));
  }
}
