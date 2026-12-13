import { ToolCall } from './tool.js';

export type LLMRole = 'system' | 'user' | 'assistant' | 'tool';

export interface LLMMessage {
  role: LLMRole;
  content: string;
  name?: string;
  /** Required when `role` is `tool`: the model tool-call this result answers. */
  toolCallId?: string;
  /** Present on assistant messages that requested tools. */
  toolCalls?: ToolCall[];
}
