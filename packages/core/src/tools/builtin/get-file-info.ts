import fs from 'node:fs/promises';
import { Tool } from '../../types/tool.js';
import { createWorkspace, resolveSafeWorkspacePath } from '../../workspace/boundary.js';

export function createGetFileInfoTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'get_file_info',
      description: 'Retrieve file or directory metadata (type, byte size, modification time) inside the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative path' },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const filePath = String(input.path ?? '');
      const resolved = await resolveSafeWorkspacePath(workspace, filePath);
      const stat = await fs.stat(resolved.absolute);
      const kind = stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : 'other';

      return {
        ok: true,
        output: `${resolved.relative} (${kind}, ${stat.size} bytes, modified ${stat.mtime.toISOString()})`,
        metadata: {
          path: resolved.relative,
          kind,
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        },
      };
    },
  };
}
