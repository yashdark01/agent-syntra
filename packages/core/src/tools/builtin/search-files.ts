import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { walkWorkspaceEntries } from '../../workspace/filesystem.js';

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(escaped, 'i');
}

export function createSearchFilesTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'search_files',
      description: 'Search workspace file paths by glob or substring pattern.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Filename substring or glob pattern (e.g. "*.ts")' },
          path: { type: 'string', description: 'Optional workspace-relative subdirectory (default ".")' },
          maxResults: { type: 'integer', description: 'Maximum matching paths (default 100)' },
        },
        required: ['pattern'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const pattern = String(input.pattern ?? '').trim();
      if (!pattern) {
        return { ok: false, output: '', error: 'Search pattern cannot be empty.' };
      }

      const startPath = typeof input.path === 'string' && input.path.trim() ? input.path : '.';
      const maxResults =
        typeof input.maxResults === 'number' && input.maxResults > 0
          ? Math.min(500, Math.floor(input.maxResults))
          : 100;

      const entries = await walkWorkspaceEntries(workspace, startPath, {
        recursive: true,
        maxEntries: 2000,
      });

      const isGlob = /[*?]/.test(pattern);
      const matcher = isGlob ? globToRegExp(pattern) : null;
      const lower = pattern.toLowerCase();

      const matches = entries
        .filter((entry) => !entry.isDirectory)
        .map((entry) => entry.relativePath)
        .filter((rel) => (matcher ? matcher.test(rel) : rel.toLowerCase().includes(lower)))
        .slice(0, maxResults);

      return {
        ok: true,
        output: matches.join('\n') || 'No matching files found.',
        metadata: { count: matches.length },
      };
    },
  };
}
