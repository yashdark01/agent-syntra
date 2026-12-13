export interface AgentRunConfig {
  /** Hard stop for model↔tool iterations in a single user turn. Default 20. */
  maxTurns?: number;
  /** Cap tool calls emitted in one model response. Default 8. */
  maxToolCallsPerTurn?: number;
}

export interface AgentRunState {
  turn: number;
  toolCalls: number;
  aborted: boolean;
}
