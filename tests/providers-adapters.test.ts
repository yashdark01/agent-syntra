import { describe, it, expect, vi } from 'vitest';
import OpenAI from 'openai';
import {
  AuthenticationError,
  LLMStreamEvent,
  ProviderUnavailableError,
} from '@syntra/core';
import {
  AnthropicProvider,
  GeminiProvider,
  GroqProvider,
  OllamaProvider,
  OpenAIProvider,
} from '@syntra/providers';

function makeOpenAIApiError(status: number, message: string): OpenAI.APIError {
  return new OpenAI.APIError(status, { message }, message, new Headers());
}

describe('Provider adapters (mocked SDKs, retry & tool calling)', () => {
  it('retries OpenAI generate on 429 and returns toolCalls', async () => {
    const provider = new OpenAIProvider({
      apiKey: 'sk-test-1234',
      retry: { maxAttempts: 3, initialDelayMs: 1, maxDelayMs: 5 },
    });

    const create = vi
      .fn()
      .mockRejectedValueOnce(makeOpenAIApiError(429, 'rate limit'))
      .mockResolvedValueOnce({
        model: 'gpt-4o',
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'read_file', arguments: '{"path":"README.md"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });

    vi.spyOn(
      provider as unknown as { getClient: () => Promise<unknown> },
      'getClient'
    ).mockResolvedValue({
      chat: { completions: { create } },
    });

    const response = await provider.generate({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'read README' }],
      tools: [
        {
          name: 'read_file',
          description: 'Read file',
          parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        },
      ],
    });

    expect(create).toHaveBeenCalledTimes(2);
    expect(response.toolCalls).toEqual([
      { id: 'call_1', name: 'read_file', arguments: { path: 'README.md' } },
    ]);
  });

  it('does not retry OpenAI on 401 AuthenticationError', async () => {
    const provider = new OpenAIProvider({
      apiKey: 'sk-bad',
      retry: { maxAttempts: 3, initialDelayMs: 1, maxDelayMs: 5 },
    });

    const create = vi.fn().mockRejectedValue(makeOpenAIApiError(401, 'invalid key'));
    vi.spyOn(
      provider as unknown as { getClient: () => Promise<unknown> },
      'getClient'
    ).mockResolvedValue({
      chat: { completions: { create } },
    });

    await expect(
      provider.generate({
        model: 'gpt-4o',
        messages: [{ role: 'user', content: 'hi' }],
      })
    ).rejects.toThrowError(AuthenticationError);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('validates Anthropic credentials via models.list and streams tool_use blocks', async () => {
    const provider = new AnthropicProvider({
      apiKey: 'sk-ant-test',
      retry: { maxAttempts: 2, initialDelayMs: 1, maxDelayMs: 5 },
    });

    const listModels = vi.fn().mockResolvedValue({ data: [] });
    const create = vi.fn().mockImplementation(async () => {
      async function* events() {
        yield { type: 'message_start', message: { usage: { input_tokens: 12 } } };
        yield {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'tool_use', id: 'tu_1', name: 'list_directory', input: {} },
        };
        yield {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '{"path":"src"}' },
        };
        yield { type: 'content_block_stop', index: 0 };
        yield { type: 'message_delta', usage: { output_tokens: 4 } };
      }
      return events();
    });

    vi.spyOn(
      provider as unknown as { getClient: () => Promise<unknown> },
      'getClient'
    ).mockResolvedValue({
      models: { list: listModels },
      messages: { create },
    });

    expect(await provider.validateCredentials()).toBe(true);
    expect(listModels).toHaveBeenCalledWith({ limit: 1 });

    const out: LLMStreamEvent[] = [];
    for await (const ev of provider.stream({
      model: 'claude-3-5-sonnet-20241022',
      messages: [
        { role: 'user', content: 'check src' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'prev', name: 'file_exists', arguments: { path: 'src' } }],
        },
        { role: 'tool', name: 'file_exists', toolCallId: 'prev', content: 'true' },
      ],
      tools: [
        {
          name: 'list_directory',
          description: 'List directory',
          parameters: { type: 'object', properties: { path: { type: 'string' } } },
        },
      ],
    })) {
      out.push(ev);
    }

    const toolCallEvent = out.find((e) => e.type === 'tool.call');
    expect(toolCallEvent?.type).toBe('tool.call');
    if (toolCallEvent?.type === 'tool.call') {
      expect(toolCallEvent.call).toEqual({
        id: 'tu_1',
        name: 'list_directory',
        arguments: { path: 'src' },
      });
    }
  });

  it('maps Gemini functionCalls and functionResponse parts cleanly', async () => {
    const provider = new GeminiProvider({
      apiKey: 'AIzaTestKey',
      retry: { maxAttempts: 2, initialDelayMs: 1, maxDelayMs: 5 },
    });

    const generateContent = vi.fn().mockResolvedValue({
      text: '',
      functionCalls: [{ id: 'g_1', name: 'read_file', args: { path: 'package.json' } }],
      usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 3, totalTokenCount: 11 },
    });

    vi.spyOn(
      provider as unknown as { getClient: () => Promise<unknown> },
      'getClient'
    ).mockResolvedValue({
      models: { generateContent },
    });

    const res = await provider.generate({
      model: 'gemini-3.8-flash',
      messages: [
        { role: 'user', content: 'check pkg' },
        { role: 'tool', name: 'file_exists', toolCallId: 'g_0', content: 'true' },
      ],
      tools: [
        {
          name: 'read_file',
          description: 'Read file',
          parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        },
      ],
    });

    expect(res.toolCalls).toEqual([
      { id: 'g_1', name: 'read_file', arguments: { path: 'package.json' } },
    ]);
  });

  it('retries Groq on 503 and maps Ollama ECONNREFUSED cleanly', async () => {
    const groq = new GroqProvider({
      apiKey: 'gsk_test',
      retry: { maxAttempts: 3, initialDelayMs: 1, maxDelayMs: 5 },
    });

    const groqCreate = vi
      .fn()
      .mockRejectedValueOnce(makeOpenAIApiError(503, 'unavailable'))
      .mockResolvedValueOnce({
        model: 'llama-3.3-70b-versatile',
        choices: [{ message: { content: 'ok' } }],
        usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 },
      });

    vi.spyOn(
      groq as unknown as { getClient: () => Promise<unknown> },
      'getClient'
    ).mockResolvedValue({
      chat: { completions: { create: groqCreate } },
    });

    const groqRes = await groq.generate({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(groqRes.content).toBe('ok');
    expect(groqCreate).toHaveBeenCalledTimes(2);

    const ollama = new OllamaProvider({
      baseURL: 'http://127.0.0.1:11434',
      retry: { maxAttempts: 1, initialDelayMs: 1, maxDelayMs: 5 },
    });
    vi.spyOn(
      ollama as unknown as { getClient: () => unknown },
      'getClient'
    ).mockReturnValue({
      chat: {
        completions: {
          create: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:11434')),
        },
      },
    });

    await expect(
      ollama.generate({
        model: 'qwen2.5:3b',
        messages: [{ role: 'user', content: 'hi' }],
      })
    ).rejects.toThrowError(ProviderUnavailableError);
  });
});
