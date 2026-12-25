import type PubNub from 'pubnub';
import type { Answerer, ChatTurn } from '../../agent.js';
import { ADMIN_ID, isText, isVisitorChannel, type TextPayload } from '../protocol.js';
import { hasKeys, json, serverClient, type Handler, type PubNubServerKeys } from './shared.js';

/**
 * The endpoint PubNubVisitorConnection's `agentEndpoint` calls after each
 * visitor message: a bot that answers for you until you step in.
 *
 *  - waits a moment, so several messages in a row get one answer;
 *  - only answers the visitor's latest message (which also proves it exists);
 *  - stays out of a chat for a while after you reply yourself, even while it was thinking;
 *  - stops after a number of replies per chat;
 *  - shows "typing" while it thinks, and leaves questions it can't answer to you.
 *
 *   export const POST = createPubNubAgentHandler({ ...keys, agentName: 'Ana', answer });
 */

export interface AgentHandlerOptions extends PubNubServerKeys {
  /** Writes the reply, e.g. createGeminiAnswerer() from webchat-ui/gemini. */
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createPubNubAgentHandler(options: AgentHandlerOptions): Handler {
  const {
    answer,
    agentName,
    historyCount = 20,
    humanHandoffMs = 30 * 60_000,
    maxBotReplies = 15,
    debounceMs = 1000,
  } = options;

  return async (request) => {
    if (!hasKeys(options)) return json({ error: 'Agent is not configured.' }, 500);

    let body: { channel?: string; timetoken?: string };
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid request body.' }, 400);
    }
    const { channel, timetoken } = body;
    if (!channel || !isVisitorChannel(channel) || !timetoken || !/^\d+$/.test(timetoken)) {
      return json({ error: 'Invalid request.' }, 400);
    }

    const pubnub = serverClient(options, ADMIN_ID);
    const setTyping = (typing: boolean) => pubnub.signal({ channel, message: { typing } }).catch(() => {});

    const loadHistory = async (count: number) => {
      const res = await pubnub.fetchMessages({ channels: [channel], count });
      return (res.channels[channel] ?? [])
        .filter((item) => isText(item.message))
        .map((item) => ({ ...(item.message as unknown as TextPayload), timetoken: String(item.timetoken) }));
    };
    /** Whether this visitor message is still the last one, so nobody answered it or followed up. */
    const isWaiting = (messages: Awaited<ReturnType<typeof loadHistory>>) => {
      const last = messages.at(-1);
      return !!last && last.sender !== ADMIN_ID && last.timetoken === timetoken;
    };

    await sleep(debounceMs);
    const history = await loadHistory(MAX_HISTORY);
    if (!isWaiting(history)) return json({ replied: false });

    const now = Date.now();
    const humanActive = history.some((m) => m.sender === ADMIN_ID && !m.bot && now - (m.ts ?? 0) < humanHandoffMs);
    const botReplies = history.filter((m) => m.bot).length;
    if (humanActive || botReplies >= maxBotReplies) {
      console.info(`pubnub agent: skipped, ${humanActive ? 'a human replied recently' : 'reply limit reached'}`);
      return json({ replied: false });
    }

    const turns: ChatTurn[] = history.slice(-historyCount).map((m) => ({ fromVisitor: m.sender !== ADMIN_ID, text: m.text }));

    try {
      await setTyping(true);
      const result = await answer(turns);
      if (!result.canAnswer || !result.reply) {
        console.info(`pubnub agent: left this one to a human: ${result.reason}`);
        await setTyping(false);
        return json({ replied: false });
      }

      // Answering takes a while: someone may have replied, or the visitor added something, meanwhile.
      if (!isWaiting(await loadHistory(1))) {
        console.info('pubnub agent: skipped, the chat moved on while answering');
        await setTyping(false);
        return json({ replied: false });
      }

      const reply: TextPayload = {
        type: 'text',
        id: crypto.randomUUID(),
        text: result.reply,
        sender: ADMIN_ID,
        name: agentName,
        ts: Date.now(),
        bot: true,
      };
      await pubnub.publish({ channel, message: reply as unknown as PubNub.Payload });
      return json({ replied: true });
    } catch (err) {
      console.error('pubnub agent error', err);
      await setTyping(false);
      return json({ error: 'Agent failed.' }, 500);
    }
  };
}
