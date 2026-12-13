import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { readWorkspaceFile } from '../../workspace/filesystem.js';

export function createReadFileTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'read_file',
      description: 'Read UTF-8 text contents of a file inside the workspace, with optional 1-based line slicing.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative or in-workspace path to the file' },
          startLine: { type: 'integer', description: 'Optional 1-based inclusive start line' },
          endLine: { type: 'integer', description: 'Optional 1-based inclusive end line' },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const filePath = String(input.path ?? '');
      const raw = await readWorkspaceFile(workspace, filePath);
      const lines = raw.split('\n');

      const start =
        typeof input.startLine === 'number' && input.startLine >= 1
          ? Math.floor(input.startLine)
          : 1;
      const end =
        typeof input.endLine === 'number' && input.endLine >= start
          ? Math.min(lines.length, Math.floor(input.endLine))
          : lines.length;

      const sliced = lines
        .slice(start - 1, end)
        .map((line, idx) => `${start + idx}: ${line}`)
        .join('\n');

      return {
        ok: true,
        output: sliced,
        metadata: { path: filePath, startLine: start, endLine: end, totalLines: lines.length },
      };
    },
  };
}
