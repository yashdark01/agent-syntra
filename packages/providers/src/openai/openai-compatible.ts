import OpenAI from 'openai';
import {
  LLMMessage,
  ToolCall,
  ToolDefinition,
  toOpenAIFunction,
} from '@syntra/core';

export function parseToolArguments(raw: string | undefined): Record<string, unknown> {
  if (!raw || !raw.trim()) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export function toOpenAIMessages(messages: LLMMessage[]): OpenAI.ChatCompletionMessageParam[] {
  return messages.map((m) => {
    if (m.role === 'system') {
      return { role: 'system', content: m.content, name: m.name };
    }
    if (m.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: m.toolCallId ?? '',
        content: m.content,
      };
    }
    if (m.role === 'assistant') {
      if (m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments ?? {}),
            },
          })),
        };
      }
      return { role: 'assistant', content: m.content, name: m.name };
    }
    return { role: 'user', content: m.content, name: m.name };
  });
}

export function toOpenAITools(tools?: ToolDefinition[]): OpenAI.ChatCompletionTool[] | undefined {
  if (!tools || tools.length === 0) {
    return undefined;
  }
  return tools.map((tool) => toOpenAIFunction(tool) as OpenAI.ChatCompletionTool);
}

export function extractOpenAIToolCalls(
  toolCalls?: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[]
): ToolCall[] | undefined {
  if (!toolCalls || toolCalls.length === 0) {
    return undefined;
  }
  return toolCalls.map((tc) => ({
    id: tc.id,
    name: tc.function.name,
    arguments: parseToolArguments(tc.function.arguments),
  }));
}

interface PendingToolCall {
  id: string;
  name: string;
  argumentsText: string;
}

export class OpenAIToolCallAccumulator {
  private pending = new Map<number, PendingToolCall>();

  public push(
    deltas?: OpenAI.Chat.Completions.ChatCompletionChunk.Choice.Delta.ToolCall[]
  ): void {
    if (!deltas) return;
    for (const delta of deltas) {
      const existing = this.pending.get(delta.index) ?? {
        id: delta.id || `call_${delta.index}`,
        name: '',
        argumentsText: '',
      };
      if (delta.id) existing.id = delta.id;
      if (delta.function?.name) existing.name += delta.function.name;
      if (delta.function?.arguments) existing.argumentsText += delta.function.arguments;
      this.pending.set(delta.index, existing);
    }
  }

  public finalize(): ToolCall[] {
    if (this.pending.size === 0) return [];
    const sorted = [...this.pending.entries()].sort((a, b) => a[0] - b[0]);
    return sorted.map(([, item]) => ({
      id: item.id,
      name: item.name,
      arguments: parseToolArguments(item.argumentsText),
    }));
  }
}
