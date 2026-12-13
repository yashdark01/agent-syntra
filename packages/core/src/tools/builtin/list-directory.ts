import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { walkWorkspaceEntries } from '../../workspace/filesystem.js';

export function createListDirectoryTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'list_directory',
      description: 'List files and subdirectories inside a workspace directory.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative directory path (defaults to ".")' },
          recursive: { type: 'boolean', description: 'Whether to list subdirectories recursively (default false)' },
          maxEntries: { type: 'integer', description: 'Maximum entries to return (default 200)' },
        },
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const dirPath = typeof input.path === 'string' && input.path.trim() ? input.path : '.';
      const recursive = Boolean(input.recursive);
      const maxEntries =
        typeof input.maxEntries === 'number' && input.maxEntries > 0
          ? Math.min(1000, Math.floor(input.maxEntries))
          : 200;

      const entries = await walkWorkspaceEntries(workspace, dirPath, {
        recursive,
        maxEntries,
      });

      const formatted = entries
        .map((entry) => (entry.isDirectory ? `${entry.relativePath}/` : entry.relativePath))
        .join('\n');

      return {
        ok: true,
        output: formatted || '(empty directory)',
        metadata: { count: entries.length },
      };
    },
  };
}
