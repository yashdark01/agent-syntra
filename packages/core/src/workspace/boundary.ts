import fs from 'node:fs/promises';
import path from 'node:path';
import { WorkspaceBoundaryError } from '../errors/domain-errors.js';
import { ResolvedWorkspacePath, Workspace } from './types.js';

export function createWorkspace(root: string): Workspace {
  const resolved = path.resolve(root);
  return { root: resolved };
}

function isInsideRoot(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Resolve a user-supplied path against the workspace root.
 * Absolute paths are allowed only when they still resolve inside the root.
 */
export function resolveWorkspacePath(workspace: Workspace, inputPath: string): ResolvedWorkspacePath {
  if (!inputPath || inputPath.includes('\0')) {
    throw new WorkspaceBoundaryError(workspace.root, inputPath);
  }

  const absolute = path.resolve(workspace.root, inputPath);
  if (!isInsideRoot(workspace.root, absolute)) {
    throw new WorkspaceBoundaryError(workspace.root, inputPath);
  }

  const relative = path.relative(workspace.root, absolute).split(path.sep).join('/');
  return { absolute, relative };
}

async function resolveRealTarget(target: string): Promise<string> {
  const missingSegments: string[] = [];
  let probe = target;

  while (true) {
    try {
      const realAncestor = await fs.realpath(probe);
      return missingSegments.length > 0
        ? path.join(realAncestor, ...missingSegments)
        : realAncestor;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw err;
      }
      const parent = path.dirname(probe);
      if (parent === probe) {
        return target;
      }
      missingSegments.unshift(path.basename(probe));
      probe = parent;
    }
  }
}

/**
 * Resolve a workspace path and verify symlink containment via `fs.realpath`.
 */
export async function resolveSafeWorkspacePath(
  workspace: Workspace,
  inputPath: string
): Promise<ResolvedWorkspacePath> {
  const lexical = resolveWorkspacePath(workspace, inputPath);
  const realRoot = await fs.realpath(workspace.root).catch(() => path.resolve(workspace.root));
  const realTarget = await resolveRealTarget(lexical.absolute);

  if (!isInsideRoot(realRoot, realTarget)) {
    throw new WorkspaceBoundaryError(workspace.root, inputPath);
  }

  return lexical;
}
