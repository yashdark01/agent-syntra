import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import {
  readWorkspaceFile,
  workspaceFileExists,
  writeWorkspaceFile,
} from '../../workspace/filesystem.js';
import { createUnifiedDiff } from '../diff.js';

export function createWriteFileTool(): Tool {
  return {
    risk: 'write',
    definition: {
      name: 'write_file',
      description: 'Create or overwrite a UTF-8 file inside the workspace (creates missing parent directories).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative path to write' },
          content: { type: 'string', description: 'Full file contents to write' },
        },
        required: ['path', 'content'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const filePath = String(input.path ?? '');
      const content = String(input.content ?? '');

      const existed = await workspaceFileExists(workspace, filePath);
      const before = existed ? await readWorkspaceFile(workspace, filePath) : '';
      await writeWorkspaceFile(workspace, filePath, content);
      const diff = createUnifiedDiff(filePath, before, content);

      return {
        ok: true,
        output: `Wrote ${filePath} (${content.length} bytes).`,
        metadata: { path: filePath, created: !existed, diff },
      };
    },
  };
}
