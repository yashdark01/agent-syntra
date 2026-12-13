import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ToolExecutor, ToolRegistry, createBuiltinTools } from '@syntra/core';

describe('Phase 2 Builtin Tools', () => {
  let root: string;
  let executor: ToolExecutor;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'syntra-builtins-'));
    const registry = new ToolRegistry();
    for (const tool of createBuiltinTools()) {
      registry.register(tool);
    }
    executor = new ToolExecutor(registry);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const ctx = (id: string) => ({ workspaceRoot: root, callId: id });

  it('writes, reads, patches, stats, lists, and searches files inside the workspace', async () => {
    const writeRes = await executor.execute(
      {
        id: '1',
        name: 'write_file',
        arguments: { path: 'src/app.ts', content: 'const a = 1;\nconst b = 2;\n' },
      },
      ctx('1')
    );
    expect(writeRes.ok).toBe(true);

    const existsRes = await executor.execute(
      { id: '2', name: 'file_exists', arguments: { path: 'src/app.ts' } },
      ctx('2')
    );
    expect(existsRes.output).toBe('true');

    const patchRes = await executor.execute(
      {
        id: '3',
        name: 'apply_patch',
        arguments: { path: 'src/app.ts', oldText: 'const b = 2;', newText: 'const b = 99;' },
      },
      ctx('3')
    );
    expect(patchRes.ok).toBe(true);
    expect(patchRes.output).toContain('+const b = 99;');

    const readRes = await executor.execute(
      { id: '4', name: 'read_file', arguments: { path: 'src/app.ts', startLine: 2, endLine: 2 } },
      ctx('4')
    );
    expect(readRes.ok).toBe(true);
    expect(readRes.output).toContain('2: const b = 99;');

    const infoRes = await executor.execute(
      { id: '5', name: 'get_file_info', arguments: { path: 'src/app.ts' } },
      ctx('5')
    );
    expect(infoRes.ok).toBe(true);
    expect(infoRes.output).toContain('file');

    const listRes = await executor.execute(
      { id: '6', name: 'list_directory', arguments: { path: '.', recursive: true } },
      ctx('6')
    );
    expect(listRes.output).toContain('src/app.ts');

    const searchFilesRes = await executor.execute(
      { id: '7', name: 'search_files', arguments: { pattern: '*.ts' } },
      ctx('7')
    );
    expect(searchFilesRes.output).toContain('src/app.ts');

    const searchTextRes = await executor.execute(
      { id: '8', name: 'search_text', arguments: { query: 'b = 99' } },
      ctx('8')
    );
    expect(searchTextRes.output).toContain('src/app.ts:2: const b = 99;');
  });

  it('rejects workspace escapes across builtin tools', async () => {
    const res = await executor.execute(
      { id: '1', name: 'read_file', arguments: { path: '../../etc/passwd' } },
      ctx('1')
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/outside the workspace/i);
  });

  it('executes shell commands in workspace and returns failure on non-zero exit', async () => {
    const okRes = await executor.execute(
      { id: '1', name: 'run_command', arguments: { command: 'echo hello-syntra' } },
      ctx('1')
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.output).toContain('hello-syntra');

    const failRes = await executor.execute(
      { id: '2', name: 'run_command', arguments: { command: 'exit 2' } },
      ctx('2')
    );
    expect(failRes.ok).toBe(false);
    expect(failRes.error).toContain('code 2');
  });
});
