import { describe, it, expect } from 'vitest';
import {
  ToolExecutor,
  ToolRegistry,
  createEchoTool,
  toOpenAIFunction,
} from '@syntra/core';

describe('ToolRegistry and ToolExecutor', () => {
  const context = { workspaceRoot: '/tmp/workspace', callId: 'call_1' };

  it('registers tools and exposes definitions', () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    expect(registry.definitions().map((tool) => tool.name)).toEqual(['echo']);
    expect(toOpenAIFunction(registry.definitions()[0]!).function.name).toBe('echo');
  });

  it('rejects duplicate registration', () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    expect(() => registry.register(createEchoTool())).toThrow(/already registered/);
  });

  it('executes a registered tool', async () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    const executor = new ToolExecutor(registry);
    const result = await executor.execute(
      { id: 'call_1', name: 'echo', arguments: { text: 'hi' } },
      context
    );
    expect(result).toEqual({ ok: true, output: 'hi' });
  });

  it('returns an error for unknown tools and missing arguments', async () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    const executor = new ToolExecutor(registry);

    const unknown = await executor.execute(
      { id: 'call_1', name: 'missing', arguments: {} },
      context
    );
    expect(unknown.ok).toBe(false);

    const missing = await executor.execute(
      { id: 'call_2', name: 'echo', arguments: {} },
      context
    );
    expect(missing.error).toMatch(/text/);
  });

  it('honors a denying permission authorizer', async () => {
    const registry = new ToolRegistry();
    registry.register(createEchoTool());
    const executor = new ToolExecutor(registry, {
      async authorize() {
        return 'deny';
      },
    });
    const result = await executor.execute(
      { id: 'call_1', name: 'echo', arguments: { text: 'nope' } },
      context
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Permission denied/);
  });
});
