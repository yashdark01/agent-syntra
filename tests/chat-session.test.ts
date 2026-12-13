import { describe, it, expect, vi } from 'vitest';
import { CancellationError, LLMProvider, LLMRequest, LLMStreamEvent } from '@syntra/core';
import { ProviderRegistry, MockLLMProvider } from '@syntra/providers';
import { ConfigManager } from '@syntra/config';
import { ChatSession } from '../apps/cli/src/chat/chat-session.js';
import { TerminalRenderer } from '../apps/cli/src/ui/terminal-renderer.js';
import { TerminalInput } from '../apps/cli/src/ui/terminal-input.js';

function createSession(provider: LLMProvider, configDir: string): ChatSession {
  const registry = new ProviderRegistry();
  registry.register(provider);

  const input = {
    pauseReadline: vi.fn(),
    resumeReadline: vi.fn(),
  } as unknown as TerminalInput;

  return new ChatSession({
    config: {
      defaultProvider: provider.id,
      defaultModel: 'mock-fast',
      streaming: true,
    },
    configManager: new ConfigManager(configDir),
    registry,
    renderer: new TerminalRenderer(),
    input,
  });
}

describe('ChatSession', () => {
  it('drops the unanswered user turn when generation is cancelled', async () => {
    const provider: LLMProvider = {
      id: 'mock',
      displayName: 'Mock Provider',
      async generate() {
        throw new Error('unused');
      },
      async *stream(request: LLMRequest): AsyncIterable<LLMStreamEvent> {
        yield { type: 'response.started' };
        await new Promise<void>((_resolve, reject) => {
          const abort = () => {
            reject(new CancellationError('Stream was cancelled', { provider: 'mock' }));
          };
          if (request.signal?.aborted) {
            abort();
            return;
          }
          request.signal?.addEventListener('abort', abort, { once: true });
        });
      },
      async validateCredentials() {
        return true;
      },
      async listModels() {
        return [];
      },
    };

    const session = createSession(provider, '/tmp/syntra-chat-cancel');
    const pending = session.submitPrompt('hello');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(session.cancelActiveGeneration()).toBe(true);
    await pending;

    expect(session.getMessages()).toEqual([]);
  });

  it('persists partial assistant text when the stream ends without completion', async () => {
    const provider: LLMProvider = {
      id: 'mock',
      displayName: 'Mock Provider',
      async generate() {
        throw new Error('unused');
      },
      async *stream(_request: LLMRequest): AsyncIterable<LLMStreamEvent> {
        yield { type: 'response.started' };
        yield { type: 'content.delta', delta: 'partial answer' };
      },
      async validateCredentials() {
        return true;
      },
      async listModels() {
        return [];
      },
    };

    const session = createSession(provider, '/tmp/syntra-chat-partial');
    await session.submitPrompt('hello');

    expect(session.getMessages()).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'partial answer' },
    ]);
  });

  it('does not treat a provider error as a cancelled user turn', async () => {
    const provider = new MockLLMProvider({
      shouldFailWith: new Error('boom'),
    });
    const session = createSession(provider, '/tmp/syntra-chat-error');
    const renderer = (session as unknown as { renderer: TerminalRenderer }).renderer;
    const renderErrorSpy = vi.spyOn(renderer, 'renderError');
    const renderCancelSpy = vi.spyOn(renderer, 'renderCancellation');

    await session.submitPrompt('hello');

    expect(renderErrorSpy).toHaveBeenCalledTimes(1);
    expect(renderCancelSpy).not.toHaveBeenCalled();
    expect(session.getMessages()).toEqual([]);
  });

  it('renders completed response content even when response.started arrives with no deltas', async () => {
    const provider: LLMProvider = {
      id: 'mock',
      displayName: 'Mock Provider',
      async generate() {
        throw new Error('unused');
      },
      async *stream(_request: LLMRequest): AsyncIterable<LLMStreamEvent> {
        yield { type: 'response.started' };
        yield {
          type: 'response.completed',
          response: {
            content: 'full fallback answer',
            model: 'mock-fast',
            provider: 'mock',
          },
        };
      },
      async validateCredentials() {
        return true;
      },
      async listModels() {
        return [];
      },
    };

    const session = createSession(provider, '/tmp/syntra-chat-completed-no-delta');
    const renderer = (session as unknown as { renderer: TerminalRenderer }).renderer;
    const renderDeltaSpy = vi.spyOn(renderer, 'renderDelta');

    await session.submitPrompt('hello');

    expect(renderDeltaSpy).toHaveBeenCalledWith('full fallback answer');
    expect(session.getMessages()).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'full fallback answer' },
    ]);
  });

  it('maps abort errors to cancellation without leaving history', async () => {
    const provider: LLMProvider = {
      id: 'mock',
      displayName: 'Mock Provider',
      async generate() {
        throw new CancellationError('aborted', { provider: 'mock' });
      },
      stream(): AsyncIterable<LLMStreamEvent> {
        return {
          [Symbol.asyncIterator]() {
            return {
              async next() {
                throw new CancellationError('aborted', { provider: 'mock' });
              },
            };
          },
        };
      },
      async validateCredentials() {
        return true;
      },
      async listModels() {
        return [];
      },
    };

    const session = createSession(provider, '/tmp/syntra-chat-abort');
    await session.submitPrompt('hello');
    expect(session.getMessages()).toEqual([]);
  });
});
