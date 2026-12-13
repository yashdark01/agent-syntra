import { CancellationError } from '../errors/domain-errors.js';
import { LLMStreamEvent } from '../events/stream-events.js';
import { ToolExecutor } from '../tools/executor.js';
import { AgentRunConfig, AgentRunState } from '../types/agent.js';
import { LLMMessage } from '../types/message.js';
import { LLMProvider } from '../types/provider.js';
import { LLMResponse } from '../types/request.js';
import { ToolCall, ToolDefinition, ToolResult } from '../types/tool.js';
import { DuplicateCallDetector } from './duplicate-detector.js';

export interface AgentRuntimeOptions {
  executor: ToolExecutor;
  workspaceRoot: string;
  duplicateLimit?: number;
}

export interface AgentTurnInput {
  provider: LLMProvider;
  model: string;
  messages: LLMMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  config?: AgentRunConfig;
  onMessage?: (message: LLMMessage) => void;
}

export class AgentRuntime {
  private readonly executor: ToolExecutor;
  private readonly workspaceRoot: string;
  private readonly duplicateLimit: number;

  constructor(options: AgentRuntimeOptions) {
    this.executor = options.executor;
    this.workspaceRoot = options.workspaceRoot;
    this.duplicateLimit = options.duplicateLimit ?? 3;
  }

  public async *streamTurn(input: AgentTurnInput): AsyncIterable<LLMStreamEvent> {
    const maxTurns = input.config?.maxTurns ?? 20;
    const maxToolCallsPerTurn = input.config?.maxToolCallsPerTurn ?? 8;
    const detector = new DuplicateCallDetector(this.duplicateLimit);
    const workingMessages = [...input.messages];
    const state: AgentRunState = { turn: 0, toolCalls: 0, aborted: false };
    let startedEmitted = false;

    while (state.turn < maxTurns) {
      state.turn += 1;
      if (input.signal?.aborted) {
        state.aborted = true;
        throw new CancellationError('Generation cancelled.', { provider: input.provider.id });
      }

      let turnContent = '';
      let completedResponse: LLMResponse | null = null;
      const streamedCalls: ToolCall[] = [];

      const stream = input.provider.stream({
        model: input.model,
        messages: workingMessages,
        tools: input.tools && input.tools.length > 0 ? input.tools : undefined,
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
        signal: input.signal,
      });

      for await (const event of stream) {
        if (input.signal?.aborted) {
          state.aborted = true;
          throw new CancellationError('Generation cancelled.', { provider: input.provider.id });
        }

        switch (event.type) {
          case 'response.started': {
            if (!startedEmitted) {
              startedEmitted = true;
              yield event;
            }
            break;
          }
          case 'content.delta': {
            turnContent += event.delta;
            yield event;
            break;
          }
          case 'usage': {
            yield event;
            break;
          }
          case 'tool.call': {
            streamedCalls.push(event.call);
            yield event;
            break;
          }
          case 'response.completed': {
            completedResponse = event.response;
            break;
          }
          case 'response.error': {
            yield event;
            throw event.error;
          }
          case 'tool.started':
          case 'tool.completed': {
            yield event;
            break;
          }
        }
      }

      const finalText = completedResponse?.content || turnContent;
      const requestedCalls =
        completedResponse?.toolCalls && completedResponse.toolCalls.length > 0
          ? completedResponse.toolCalls
          : streamedCalls;

      if (requestedCalls.length === 0 || !input.tools || input.tools.length === 0) {
        if (completedResponse) {
          if (finalText) {
            const assistantMsg: LLMMessage = { role: 'assistant', content: finalText };
            workingMessages.push(assistantMsg);
            input.onMessage?.(assistantMsg);
          }
          yield {
            type: 'response.completed',
            response: completedResponse,
          };
        } else if (finalText) {
          const assistantMsg: LLMMessage = { role: 'assistant', content: finalText };
          workingMessages.push(assistantMsg);
          input.onMessage?.(assistantMsg);
        }
        return;
      }

      const assistantTurnMsg: LLMMessage = {
        role: 'assistant',
        content: finalText,
        toolCalls: requestedCalls,
      };
      workingMessages.push(assistantTurnMsg);
      input.onMessage?.(assistantTurnMsg);

      const boundedCalls = requestedCalls.slice(0, maxToolCallsPerTurn);
      for (const call of boundedCalls) {
        state.toolCalls += 1;
        yield { type: 'tool.started', callId: call.id, name: call.name };

        let result: ToolResult;
        if (detector.record(call)) {
          result = {
            ok: false,
            output: '',
            error: `Blocked repeated identical tool call '${call.name}' to avoid an infinite loop.`,
          };
        } else {
          result = await this.executor.execute(call, {
            workspaceRoot: this.workspaceRoot,
            callId: call.id,
            signal: input.signal,
          });
        }

        yield { type: 'tool.completed', callId: call.id, result };

        const toolMsg: LLMMessage = {
          role: 'tool',
          name: call.name,
          toolCallId: call.id,
          content: result.ok
            ? result.output
            : `Error: ${result.error ?? 'Tool execution failed.'}`,
        };
        workingMessages.push(toolMsg);
        input.onMessage?.(toolMsg);
      }
    }

    const stoppedNotice = `\nStopped after reaching maximum agent turns (${maxTurns}).`;
    yield { type: 'content.delta', delta: stoppedNotice };
    yield {
      type: 'response.completed',
      response: {
        content: stoppedNotice.trim(),
        model: input.model,
        provider: input.provider.id,
      },
    };
  }
}
