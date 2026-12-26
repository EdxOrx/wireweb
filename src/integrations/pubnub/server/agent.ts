import type PubNub from 'pubnub';
import type { Answerer, ChatTurn } from '../../agent.js';
import { ADMIN_ID, isVisitorChannel, readText, type TextPayload } from '../protocol.js';
import { hasKeys, json, readBody, refuse, serverClient, type Handler, type PubNubServerKeys, type RequestLimitOptions } from './shared.js';

/**
 * The endpoint PubNubVisitorConnection's `agentEndpoint` calls after each
 * visitor message: a bot that answers for you until you step in.
 *
 *  - waits a moment, so several messages in a row get one answer;
 *  - only answers the visitor's latest message (which also proves it exists), once;
 *  - stays out of a chat for a while after you reply yourself, even while it was thinking;
 *  - stops after a number of replies per chat;
 *  - shows "typing" while it thinks, and leaves questions it can't answer to you.
 *
 *   export const POST = createPubNubAgentHandler({ ...keys, agentName: 'Ana', answer });
 */

export interface AgentHandlerOptions extends PubNubServerKeys, RequestLimitOptions {
  /** Writes the reply, e.g. createGeminiAnswerer() from wireweb-chat/gemini. */
  answer: Answerer;
  /** Name shown on the bot's replies. */
  agentName: string;
  /** Messages of context passed to `answer`. Default 20. */
  historyCount?: number;
  /** After a human replies in a chat, the bot stays out of it this long. Default 30 minutes. */
  humanHandoffMs?: number;
  /** The bot stops answering after this many replies among the chat's last 100 messages. Default 15. */
  maxBotReplies?: number;
  /** Wait before answering, so a burst of messages gets one reply. Default 1000 ms. */
  debounceMs?: number;
}

/** Most messages PubNub returns per request; the reply limit and the handoff look at all of them. */
const MAX_HISTORY = 100;
/** How long a handled message is remembered, so a repeated request doesn't answer it again. */
const HANDLED_MEMORY_MS = 60_000;

type StoredText = TextPayload & { timetoken: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Remembers recent keys: `claim` is true only the first time. Per server instance. */
function createClaims() {
  const claimed = new Map<string, number>();
  return {
    claim(key: string) {
      const now = Date.now();
      for (const [k, at] of claimed) if (now - at > HANDLED_MEMORY_MS) claimed.delete(k);
      if (claimed.has(key)) return false;
      claimed.set(key, now);
      return true;
    },
    release: (key: string) => void claimed.delete(key),
  };
}

export function createPubNubAgentHandler(options: AgentHandlerOptions): Handler {
  const {
    answer,
    agentName,
    historyCount = 20,
    humanHandoffMs = 30 * 60_000,
    maxBotReplies = 15,
    debounceMs = 1000,
  } = options;
  const claims = createClaims();

  /** Why the bot should stay out of this chat, if it should. */
  const reasonToSkip = (history: StoredText[]) => {
    const now = Date.now();
    if (history.some((m) => m.sender === ADMIN_ID && !m.bot && now - (m.ts ?? 0) < humanHandoffMs)) return 'a human replied recently';
    if (history.filter((m) => m.bot).length >= maxBotReplies) return 'reply limit reached';
  };

  /** Answers the message if it should; resolves with whether it did. */
  const respond = async (channel: string, timetoken: string) => {
    const pubnub = serverClient(options, ADMIN_ID);
    const setTyping = (typing: boolean) => pubnub.signal({ channel, message: { typing } }).catch(() => {});

    const loadHistory = async (count: number): Promise<StoredText[]> => {
      const res = await pubnub.fetchMessages({ channels: [channel], count });
      return (res.channels[channel] ?? []).flatMap((item) => {
        const text = readText(item.message, item.uuid);
        return text ? [{ ...text, timetoken: String(item.timetoken) }] : [];
      });
    };
    /** Whether this visitor message is still the last one, so nobody answered it or followed up. */
    const isWaiting = (messages: StoredText[]) => {
      const last = messages.at(-1);
      return !!last && last.sender !== ADMIN_ID && last.timetoken === timetoken;
    };

    await sleep(debounceMs);
    const history = await loadHistory(MAX_HISTORY);
    if (!isWaiting(history)) return false;
    const skip = reasonToSkip(history);
    if (skip) {
      console.info(`pubnub agent: skipped, ${skip}`);
      return false;
    }

    const turns: ChatTurn[] = history.slice(-historyCount).map((m) => ({ fromVisitor: m.sender !== ADMIN_ID, text: m.text }));
    let replied = false;
    try {
      await setTyping(true);
      const result = await answer(turns);
      if (!result.canAnswer || !result.reply) {
        console.info(`pubnub agent: left this one to a human: ${result.reason}`);
        return false;
      }
      // Answering takes a while: someone may have replied, or the visitor added something, meanwhile.
      if (!isWaiting(await loadHistory(1))) {
        console.info('pubnub agent: skipped, the chat moved on while answering');
        return false;
      }

      const reply: TextPayload = {
        type: 'text',
        // The same for every answer to this message: if two server instances
        // answer it at once, the widget and the inbox show only one.
        id: `reply-${timetoken}`,
        text: result.reply,
        sender: ADMIN_ID,
        name: agentName,
        ts: Date.now(),
        bot: true,
      };
      await pubnub.publish({ channel, message: reply as unknown as PubNub.Payload });
      return (replied = true);
    } finally {
      // The reply itself clears "typing".
      if (!replied) await setTyping(false);
    }
  };

  return async (request) => {
    if (!hasKeys(options)) return json({ error: 'Agent is not configured.' }, 500);
    const refused = await refuse(options, request);
    if (refused) return refused;

    const body = await readBody(request);
    if (!body) return json({ error: 'Invalid request body.' }, 400);
    const { channel, timetoken } = body;
    if (typeof channel !== 'string' || !isVisitorChannel(channel) || typeof timetoken !== 'string' || !/^\d+$/.test(timetoken)) {
      return json({ error: 'Invalid request.' }, 400);
    }

    const key = `${channel}:${timetoken}`;
    if (!claims.claim(key)) return json({ replied: false });
    try {
      return json({ replied: await respond(channel, timetoken) });
    } catch (err) {
      claims.release(key);
      console.error('pubnub agent error', err);
      return json({ error: 'Agent failed.' }, 500);
    }
  };
}
