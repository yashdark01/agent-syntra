import { LLMMessage } from './message.js';
import { TokenUsage } from './usage.js';
import { ToolCall, ToolDefinition } from './tool.js';

export interface LLMRequest {
  model: string;
  messages: LLMMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

export interface LLMResponse {
  content: string;
  model: string;
  provider: string;
  usage?: TokenUsage;
  toolCalls?: ToolCall[];
}
