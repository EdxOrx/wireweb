import type { AgentAnswer, Answerer, ChatTurn } from '../agent.js';

/**
 * A chat agent's answers from Google Gemini, for createPubNubAgentHandler (or
 * any agent taking an Answerer). Server only: it needs your API key.
 *
 * The model answers in JSON with { reason, canAnswer, reply }, so it can leave
 * questions it can't answer from the instructions to a human.
 *
 *   const answer = createGeminiAnswerer({ apiKey, system: () => buildPrompt() });
 */

export interface GeminiOptions {
  apiKey: string;
  /** The agent's instructions, or a function that builds them only when an answer is needed. */
  system: string | (() => string | Promise<string>);
  /** Default "gemini-flash-lite-latest": fast enough for a chat on the free tier. */
  model?: string;
  /** Tried when the first model is overloaded (503) or out of quota (429). Default "gemini-flash-latest". */
  fallbackModel?: string;
  /** Both attempts together must finish within this. Default 7000 ms (Netlify cuts functions off at 10 s). */
  timeBudgetMs?: number;
  /** Default 0.4. */
  temperature?: number;
}

export type { AgentAnswer, Answerer, ChatTurn } from '../agent.js';

export function createGeminiAnswerer(options: GeminiOptions): Answerer {
  const {
    apiKey,
    model = 'gemini-flash-lite-latest',
    fallbackModel = 'gemini-flash-latest',
    timeBudgetMs = 7000,
    temperature = 0.4,
  } = options;

  return async (turns: ChatTurn[]): Promise<AgentAnswer> => {
    if (!apiKey) throw new Error('The Gemini API key is not set.');
    const system = typeof options.system === 'function' ? await options.system() : options.system;

    // Gemini expects the conversation to open with a user turn.
    const start = turns.findIndex((t) => t.fromVisitor);
    const contents = turns.slice(Math.max(start, 0)).map((t) => ({
      role: t.fromVisitor ? 'user' : 'model',
      parts: [{ text: t.text }],
    }));

    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: {
        temperature,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          // reason comes first so the model decides before it writes the reply.
          properties: {
            reason: { type: 'STRING' },
            canAnswer: { type: 'BOOLEAN' },
            reply: { type: 'STRING' },
          },
          required: ['reason', 'canAnswer', 'reply'],
          propertyOrdering: ['reason', 'canAnswer', 'reply'],
        },
      },
    });

    const deadline = Date.now() + timeBudgetMs;
    let res!: Response;
    for (const name of [model, fallbackModel]) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${name}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1)),
      });
      if (res.status !== 503 && res.status !== 429) break;
    }
    if (!res.ok) throw new Error(`Gemini answered ${res.status}: ${await res.text()}`);

    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { reason: 'Empty response', canAnswer: false, reply: '' };
    const answer = JSON.parse(text) as AgentAnswer;
    return {
      reason: String(answer.reason ?? ''),
      canAnswer: answer.canAnswer === true,
      reply: String(answer.reply ?? '').trim(),
    };
  };
}
