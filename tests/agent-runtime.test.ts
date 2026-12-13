import { describe, it, expect, vi } from 'vitest';
import {
  AgentRuntime,
  DuplicateCallDetector,
  LLMMessage,
  LLMStreamEvent,
  PermissionEngine,
  ToolExecutor,
  ToolRegistry,
  createEchoTool,
} from '@syntra/core';
import { MockLLMProvider } from '@syntra/providers';

describe('PermissionEngine, DuplicateCallDetector, and AgentRuntime', () => {
  it('auto-allows read tools, caches allow_session, and fails safe without prompt', async () => {
    const promptFn = vi.fn().mockResolvedValueOnce('allow_session').mockResolvedValueOnce('deny');
    const engine = new PermissionEngine({
      autoAllowRead: true,
      prompt: { prompt: promptFn },
    });

    expect(
      await engine.authorize({ toolName: 'read_file', risk: 'read', input: { path: 'a.ts' } })
    ).toBe('allow');
    expect(promptFn).not.toHaveBeenCalled();

    expect(
      await engine.authorize({ toolName: 'write_file', risk: 'write', input: { path: 'a.ts' } })
    ).toBe('allow');
    expect(
      await engine.authorize({ toolName: 'write_file', risk: 'write', input: { path: 'b.ts' } })
    ).toBe('allow');
    expect(promptFn).toHaveBeenCalledTimes(1);

    const headless = new PermissionEngine({ autoAllowRead: true });
    expect(
      await headless.authorize({ toolName: 'run_command', risk: 'execute', input: { command: 'ls' } })
    ).toBe('deny');
  });

  it('detects repeated identical tool calls independent of key ordering', () => {
    const detector = new DuplicateCallDetector(2);
    expect(detector.record({ id: '1', name: 'read_file', arguments: { a: 1, b: 2 } })).toBe(false);
    expect(detector.record({ id: '2', name: 'read_file', arguments: { b: 2, a: 1 } })).toBe(false);
    expect(detector.record({ id: '3', name: 'read_file', arguments: { a: 1, b: 2 } })).toBe(true);
  });

  it('runs multi-turn tool execution loop and returns final assistant response', async () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    const executor = new ToolExecutor(registry);
    const runtime = new AgentRuntime({ executor, workspaceRoot: '/tmp/ws' });

    let turn = 0;
    const provider = new MockLLMProvider({
      chunkDelayMs: 0,
      responseHandler(request) {
        turn += 1;
        if (turn === 1) {
          return {
            content: '',
            toolCalls: [{ id: 'tc_1', name: 'echo', arguments: { text: 'syntra-ok' } }],
          };
        }
        const toolReply = request.messages.find((m) => m.role === 'tool');
        return {
          content: `Done: ${toolReply?.content ?? ''}`,
        };
      },
    });

    const recorded: LLMMessage[] = [];
    const events: LLMStreamEvent[] = [];
    for await (const ev of runtime.streamTurn({
      provider,
      model: 'mock-fast',
      messages: [{ role: 'user', content: 'Use echo' }],
      tools: registry.definitions(),
      onMessage: (m) => recorded.push(m),
    })) {
      events.push(ev);
    }

    expect(events.some((e) => e.type === 'tool.started')).toBe(true);
    expect(events.some((e) => e.type === 'tool.completed')).toBe(true);
    const completed = events.find((e) => e.type === 'response.completed');
    expect(completed?.type).toBe('response.completed');
    if (completed?.type === 'response.completed') {
      expect(completed.response.content).toBe('Done: syntra-ok');
    }
    expect(recorded.map((m) => m.role)).toEqual(['assistant', 'tool', 'assistant']);
  });
});
