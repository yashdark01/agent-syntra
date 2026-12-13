import { describe, it, expect } from 'vitest';
import type {
  LLMMessage,
  LLMRequest,
  LLMStreamEvent,
  Tool,
  ToolCall,
  ToolDefinition,
} from '@syntra/core';

describe('tool contracts', () => {
  const definition: ToolDefinition = {
    name: 'read_file',
    description: 'Read a UTF-8 file inside the workspace',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Workspace-relative path' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  };

  it('attaches tool definitions to LLMRequest', () => {
    const request: LLMRequest = {
      model: 'mock-fast',
      messages: [{ role: 'user', content: 'Read README.md' }],
      tools: [definition],
    };
    expect(request.tools?.[0]?.name).toBe('read_file');
    expect(request.tools?.[0]?.parameters.required).toEqual(['path']);
  });

  it('round-trips assistant tool calls and tool-result messages', () => {
    const call: ToolCall = {
      id: 'call_1',
      name: 'read_file',
      arguments: { path: 'README.md' },
    };
    const assistant: LLMMessage = {
      role: 'assistant',
      content: '',
      toolCalls: [call],
    };
    const result: LLMMessage = {
      role: 'tool',
      name: 'read_file',
      toolCallId: 'call_1',
      content: 'file contents',
    };

    expect(assistant.toolCalls?.[0]?.id).toBe(result.toolCallId);
  });

  it('narrows tool stream events', () => {
    const events: LLMStreamEvent[] = [
      { type: 'tool.call', call: { id: 'call_1', name: 'read_file', arguments: { path: 'a.ts' } } },
      { type: 'tool.started', callId: 'call_1', name: 'read_file' },
      { type: 'tool.completed', callId: 'call_1', result: { ok: true, output: 'ok' } },
    ];

    const completed = events.find((event) => event.type === 'tool.completed');
    expect(completed?.type).toBe('tool.completed');
    if (completed?.type === 'tool.completed') {
      expect(completed.result.ok).toBe(true);
    }
  });

  it('describes an executable Tool without running I/O', async () => {
    const tool: Tool = {
      definition,
      risk: 'read',
      async execute(input) {
        return { ok: true, output: String(input.path) };
      },
    };

    const result = await tool.execute({ path: 'README.md' }, {
      workspaceRoot: '/tmp/workspace',
      callId: 'call_1',
    });
    expect(result).toEqual({ ok: true, output: 'README.md' });
  });
});
