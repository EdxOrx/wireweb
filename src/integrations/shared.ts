import type { ChatMessageData, ChatWidget, MessageStatus } from '../components/index.js';

/** Helpers shared by the ready-made backend connections. */

const STATUS_RANK: Record<MessageStatus, number> = { failed: 0, sending: 1, sent: 2, seen: 3 };

/** Moves a message's status forward only (an echo must not undo "seen"); "failed" always applies. */
export function advanceStatus(widget: ChatWidget, id: string, status: MessageStatus) {
  const current = widget.messages.find((m) => m.id === id)?.status;
  if (!current || STATUS_RANK[status] > STATUS_RANK[current] || status === 'failed') widget.updateMessage(id, { status });
}

/**
 * Merges loaded messages (oldest first) into the widget, by id. The first load goes
 * before whatever arrived or was sent meanwhile; later ones (after a reconnect)
 * append what was missed, which counts as unread like any live message.
 */
export function mergeHistory(widget: ChatWidget, history: ChatMessageData[], firstLoad: boolean) {
  const shown = new Set(widget.messages.map((m) => m.id));
  if (firstLoad) {
    const loaded = new Set(history.map((m) => m.id));
    widget.messages = [
      ...history.map((m) => widget.messages.find((w) => w.id === m.id) ?? m),
      ...widget.messages.filter((m) => !loaded.has(m.id)),
    ];
  } else {
    history.filter((m) => !shown.has(m.id)).forEach((m) => widget.addMessage(m));
  }
  for (const m of history) if (m.status && shown.has(m.id)) advanceStatus(widget, m.id, m.status);
}

const RETRY_MS = 2000;
const MAX_RETRY_MS = 30_000;

/** Runs `connect` and, while it fails and `isCurrent()`, keeps retrying in the background. Never throws. */
export async function connectWithRetry(connect: () => Promise<void>, isCurrent: () => boolean, delay = RETRY_MS): Promise<void> {
  try {
    await connect();
  } catch (err) {
    if (!isCurrent()) return;
    console.error('Could not connect the chat, retrying', err);
    setTimeout(() => {
      if (isCurrent()) void connectWithRetry(connect, isCurrent, Math.min(delay * 2, MAX_RETRY_MS));
    }, delay);
  }
}

export function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    // Unreadable or blocked storage: start fresh.
    return null;
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The chat still works for this page view.
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
