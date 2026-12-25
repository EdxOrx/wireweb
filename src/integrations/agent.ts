/** Types shared by chat agents (bots that answer visitors) and the models behind them. */

export interface ChatTurn {
  fromVisitor: boolean;
  text: string;
}

export interface AgentAnswer {
  /** Why it can or can't answer; only logged, never shown to the visitor. */
  reason: string;
  canAnswer: boolean;
  reply: string;
}

/** Writes the agent's answer to a conversation, e.g. createGeminiAnswerer(). */
export type Answerer = (turns: ChatTurn[]) => Promise<AgentAnswer>;
