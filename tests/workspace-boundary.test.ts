import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  WorkspaceBoundaryError,
  createWorkspace,
  readWorkspaceFile,
  resolveSafeWorkspacePath,
  resolveWorkspacePath,
  writeWorkspaceFile,
  workspaceFileExists,
} from '@syntra/core';

describe('workspace boundary', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'syntra-workspace-'));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('resolves relative paths inside the root', () => {
    const workspace = createWorkspace(root);
    const resolved = resolveWorkspacePath(workspace, 'src/index.ts');
    expect(resolved.absolute).toBe(path.join(root, 'src', 'index.ts'));
    expect(resolved.relative).toBe('src/index.ts');
  });

  it('rejects parent-directory escapes', () => {
    const workspace = createWorkspace(root);
    expect(() => resolveWorkspacePath(workspace, '../secret.txt')).toThrow(WorkspaceBoundaryError);
  });

  it('rejects absolute paths outside the root', () => {
    const workspace = createWorkspace(root);
    const outside = path.join(path.dirname(root), 'outside.txt');
    expect(() => resolveWorkspacePath(workspace, outside)).toThrow(WorkspaceBoundaryError);
  });

  it('rejects null bytes', () => {
    const workspace = createWorkspace(root);
    expect(() => resolveWorkspacePath(workspace, 'file\0.txt')).toThrow(WorkspaceBoundaryError);
  });

  it('reads and writes only through the boundary', async () => {
    const workspace = createWorkspace(root);
    await writeWorkspaceFile(workspace, 'nested/dir/note.txt', 'hello');
    expect(await workspaceFileExists(workspace, 'nested/dir/note.txt')).toBe(true);
    expect(await readWorkspaceFile(workspace, 'nested/dir/note.txt')).toBe('hello');
  });

  it('rejects symlinks that escape the workspace root', async () => {
    const outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), 'syntra-outside-'));
    try {
      await fs.writeFile(path.join(outsideDir, 'secret.txt'), 'secret', 'utf8');
      await fs.symlink(outsideDir, path.join(root, 'escape'));
      const workspace = createWorkspace(root);

      await expect(resolveSafeWorkspacePath(workspace, 'escape/secret.txt')).rejects.toThrow(
        WorkspaceBoundaryError
      );
      await expect(readWorkspaceFile(workspace, 'escape/secret.txt')).rejects.toThrow(
        WorkspaceBoundaryError
      );
      await expect(writeWorkspaceFile(workspace, 'escape/new.txt', 'data')).rejects.toThrow(
        WorkspaceBoundaryError
      );
    } finally {
      await fs.rm(outsideDir, { recursive: true, force: true });
    }
  });
});
