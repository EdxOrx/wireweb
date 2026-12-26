import type { ChatStrings } from './strings.js';

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

/** An empty `locale` follows the browser. */
export const formatTime = (ts: number, locale = '') =>
  new Date(ts).toLocaleTimeString(locale || [], { hour: '2-digit', minute: '2-digit' });

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const isYesterday = (ts: number, now: number) => {
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  return sameDay(ts, y.getTime());
};

/** "now", "10:24", "Yesterday" or "Oct 3": compact time for lists. */
export const formatRelative = (ts: number, now = Date.now()) => {
  if (now - ts < 60_000) return 'now';
  if (sameDay(ts, now)) return formatTime(ts);
  if (isYesterday(ts, now)) return 'Yesterday';
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

/** "Today", "Yesterday" or "Monday, Oct 3": label for day dividers. */
export const formatDay = (
  ts: number,
  strings: Pick<ChatStrings, 'today' | 'yesterday'>,
  locale = '',
  now = Date.now(),
) => {
  if (sameDay(ts, now)) return strings.today;
  if (isYesterday(ts, now)) return strings.yesterday;
  return new Date(ts).toLocaleDateString(locale || [], { weekday: 'long', month: 'short', day: 'numeric' });
};

export { sameDay };

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
