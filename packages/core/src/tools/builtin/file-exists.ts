import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { workspaceFileExists } from '../../workspace/filesystem.js';

export function createFileExistsTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'file_exists',
      description: 'Check whether a file or directory exists inside the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative path to check' },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const filePath = String(input.path ?? '');
      const exists = await workspaceFileExists(workspace, filePath);
      return {
        ok: true,
        output: exists ? 'true' : 'false',
        metadata: { path: filePath, exists },
      };
    },
  };
}
