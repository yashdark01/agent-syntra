import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveSafeWorkspacePath } from './boundary.js';
import { Workspace } from './types.js';

export interface WorkspaceWalkEntry {
  relativePath: string;
  absolutePath: string;
  isDirectory: boolean;
}

const DEFAULT_IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', '.turbo', '.next']);

export async function readWorkspaceFile(workspace: Workspace, inputPath: string): Promise<string> {
  const resolved = await resolveSafeWorkspacePath(workspace, inputPath);
  return fs.readFile(resolved.absolute, 'utf8');
}

export async function writeWorkspaceFile(
  workspace: Workspace,
  inputPath: string,
  contents: string
): Promise<void> {
  const resolved = await resolveSafeWorkspacePath(workspace, inputPath);
  await fs.mkdir(path.dirname(resolved.absolute), { recursive: true });
  await fs.writeFile(resolved.absolute, contents, 'utf8');
}

export async function workspaceFileExists(workspace: Workspace, inputPath: string): Promise<boolean> {
  const resolved = await resolveSafeWorkspacePath(workspace, inputPath);
  try {
    await fs.access(resolved.absolute);
    return true;
  } catch {
    return false;
  }
}

export async function walkWorkspaceEntries(
  workspace: Workspace,
  startPath = '.',
  options: {
    recursive?: boolean;
    maxEntries?: number;
    includeIgnored?: boolean;
  } = {}
): Promise<WorkspaceWalkEntry[]> {
  const resolved = await resolveSafeWorkspacePath(workspace, startPath);
  const recursive = options.recursive ?? true;
  const maxEntries = options.maxEntries ?? 500;
  const includeIgnored = options.includeIgnored ?? false;
  const results: WorkspaceWalkEntry[] = [];

  async function visit(dirAbsolute: string, dirRelative: string): Promise<void> {
    if (results.length >= maxEntries) return;
    const dirents = await fs.readdir(dirAbsolute, { withFileTypes: true });
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of dirents) {
      if (results.length >= maxEntries) break;
      if (!includeIgnored && DEFAULT_IGNORED_DIRS.has(entry.name)) {
        continue;
      }

      const rel = dirRelative ? `${dirRelative}/${entry.name}` : entry.name;
      const abs = path.join(dirAbsolute, entry.name);
      const isDir = entry.isDirectory();

      results.push({
        relativePath: rel,
        absolutePath: abs,
        isDirectory: isDir,
      });

      if (isDir && recursive && results.length < maxEntries) {
        await visit(abs, rel);
      }
    }
  }

  await visit(resolved.absolute, resolved.relative === '.' ? '' : resolved.relative);
  return results;
}
