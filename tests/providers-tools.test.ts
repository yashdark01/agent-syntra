import { describe, it, expect } from 'vitest';
import {
  AuthenticationError,
  LLMStreamEvent,
  ToolDefinition,
  toAnthropicTool,
  toGeminiFunctionDeclaration,
} from '@syntra/core';
import { GroqProvider, MockLLMProvider, OllamaProvider } from '@syntra/providers';
import {
  OpenAIToolCallAccumulator,
  toOpenAIMessages,
} from '../packages/providers/src/openai/openai-compatible.js';

describe('Provider tooling & error hardening', () => {
  it('supports OLLAMA_HOST and normalizes schemes in OllamaProvider', () => {
    const prevHost = process.env.OLLAMA_HOST;
    const prevBase = process.env.OLLAMA_BASE_URL;
    try {
      delete process.env.OLLAMA_BASE_URL;
      process.env.OLLAMA_HOST = '127.0.0.1:11435/';
      const provider = new OllamaProvider();
      expect((provider as unknown as { baseURL: string }).baseURL).toBe(
        'http://127.0.0.1:11435/v1'
      );
    } finally {
      if (prevHost !== undefined) process.env.OLLAMA_HOST = prevHost;
      else delete process.env.OLLAMA_HOST;
      if (prevBase !== undefined) process.env.OLLAMA_BASE_URL = prevBase;
      else delete process.env.OLLAMA_BASE_URL;
    }
  });

  it('yields response.started and response.error when Groq stream fails getting credentials', async () => {
    const prevKey = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    try {
      const provider = new GroqProvider({
        credentialStore: {
          async get() {
            return null;
          },
          async set() {},
          async delete() {},
          async has() {
            return false;
          },
        },
      });

      const events: LLMStreamEvent[] = [];
      await expect(async () => {
        for await (const event of provider.stream({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: 'hi' }],
        })) {
          events.push(event);
        }
      }).rejects.toThrowError(AuthenticationError);

      expect(events.map((e) => e.type)).toEqual(['response.started', 'response.error']);
    } finally {
      if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey;
    }
  });

  it('converts tool definitions for Anthropic and Gemini', () => {
    const def: ToolDefinition = {
      name: 'read_file',
      description: 'Read a file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
        additionalProperties: false,
      },
    };

    const anthropic = toAnthropicTool(def);
    expect(anthropic.name).toBe('read_file');
    expect(anthropic.input_schema.type).toBe('object');
    expect(anthropic.input_schema.required).toEqual(['path']);

    const gemini = toGeminiFunctionDeclaration(def);
    expect(gemini.name).toBe('read_file');
    expect(gemini.parametersJsonSchema).toEqual(def.parameters);
  });

  it('serializes assistant toolCalls and role=tool messages for OpenAI-compatible adapters', () => {
    const mapped = toOpenAIMessages([
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'call_1', name: 'read_file', arguments: { path: 'a.txt' } }],
      },
      {
        role: 'tool',
        name: 'read_file',
        toolCallId: 'call_1',
        content: 'hello',
      },
    ]);

    expect(mapped[0]).toMatchObject({
      role: 'assistant',
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'read_file', arguments: '{"path":"a.txt"}' },
        },
      ],
    });
    expect(mapped[1]).toEqual({
      role: 'tool',
      tool_call_id: 'call_1',
      content: 'hello',
    });
  });

  it('accumulates streamed OpenAI tool call chunks and emits tool.call in MockLLMProvider', async () => {
    const acc = new OpenAIToolCallAccumulator();
    acc.push([{ index: 0, id: 'c1', function: { name: 'read_', arguments: '{"path":' } }]);
    acc.push([{ index: 0, function: { name: 'file', arguments: '"README.md"}' } }]);
    expect(acc.finalize()).toEqual([
      { id: 'c1', name: 'read_file', arguments: { path: 'README.md' } },
    ]);

    const mock = new MockLLMProvider({
      fixedToolCalls: [{ id: 'tc_1', name: 'echo', arguments: { text: 'ping' } }],
      chunkDelayMs: 0,
    });
    const events: LLMStreamEvent[] = [];
    for await (const ev of mock.stream({
      model: 'mock-fast',
      messages: [{ role: 'user', content: 'run' }],
      tools: [
        {
          name: 'echo',
          description: 'Echo',
          parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        },
      ],
    })) {
      events.push(ev);
    }

    expect(events.some((e) => e.type === 'tool.call')).toBe(true);
    const done = events.find((e) => e.type === 'response.completed');
    expect(done?.type).toBe('response.completed');
    if (done?.type === 'response.completed') {
      expect(done.response.toolCalls).toHaveLength(1);
    }
  });
});
