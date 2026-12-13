import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { readWorkspaceFile, writeWorkspaceFile } from '../../workspace/filesystem.js';
import { applySearchReplacePatch, createUnifiedDiff, PatchEdit } from '../diff.js';

export function createApplyPatchTool(): Tool {
  return {
    risk: 'write',
    definition: {
      name: 'apply_patch',
      description: 'Apply exact search-and-replace edits to an existing file inside the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative file path to modify' },
          oldText: { type: 'string', description: 'Exact text to replace (for single edit)' },
          newText: { type: 'string', description: 'Replacement text (for single edit)' },
          edits: {
            type: 'array',
            description: 'Ordered list of { oldText, newText } edits',
            items: {
              type: 'object',
              properties: {
                oldText: { type: 'string' },
                newText: { type: 'string' },
              },
              required: ['oldText', 'newText'],
            },
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const filePath = String(input.path ?? '');
      const edits: PatchEdit[] = Array.isArray(input.edits)
        ? input.edits.map((e) => {
            const item = (e ?? {}) as Record<string, unknown>;
            return {
              oldText: String(item.oldText ?? ''),
              newText: String(item.newText ?? ''),
            };
          })
        : input.oldText !== undefined && input.newText !== undefined
          ? [{ oldText: String(input.oldText), newText: String(input.newText) }]
          : [];

      if (edits.length === 0) {
        return {
          ok: false,
          output: '',
          error: 'Provide either `edits` or both `oldText` and `newText`.',
        };
      }

      const before = await readWorkspaceFile(workspace, filePath);
      const patched = applySearchReplacePatch(before, edits);
      if (!patched.ok) {
        return { ok: false, output: '', error: patched.error };
      }

      await writeWorkspaceFile(workspace, filePath, patched.content);
      const diff = createUnifiedDiff(filePath, before, patched.content);

      return {
        ok: true,
        output: diff || `Applied ${patched.appliedCount} edit(s) to ${filePath}.`,
        metadata: { path: filePath, appliedCount: patched.appliedCount, diff },
      };
    },
  };
}
