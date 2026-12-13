import { LLMResponse } from '../types/request.js';
import { TokenUsage } from '../types/usage.js';
import { LLMError } from '../errors/domain-errors.js';
import { ToolCall, ToolResult } from '../types/tool.js';

export type LLMStreamEvent =
  | {
      type: 'response.started';
    }
  | {
      type: 'content.delta';
      delta: string;
    }
  | {
      type: 'usage';
      usage: TokenUsage;
    }
  | {
      type: 'tool.call';
      call: ToolCall;
    }
  | {
      type: 'tool.started';
      callId: string;
      name: string;
    }
  | {
      type: 'tool.completed';
      callId: string;
      result: ToolResult;
    }
  | {
      type: 'response.completed';
      response: LLMResponse;
    }
  | {
      type: 'response.error';
      error: LLMError;
    };
