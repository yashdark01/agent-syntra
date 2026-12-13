import fs from 'node:fs/promises';
import { Tool } from '../../types/tool.js';
import { createWorkspace } from '../../workspace/boundary.js';
import { walkWorkspaceEntries } from '../../workspace/filesystem.js';

const MAX_FILE_BYTES = 512 * 1024;

export function createSearchTextTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'search_text',
      description: 'Search text contents across workspace files (returns path:line: match).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Substring or regex pattern to search for' },
          path: { type: 'string', description: 'Optional workspace-relative subdirectory (default ".")' },
          regex: { type: 'boolean', description: 'Treat query as regular expression (default false)' },
          caseSensitive: { type: 'boolean', description: 'Case-sensitive search (default false)' },
          maxResults: { type: 'integer', description: 'Maximum matching lines (default 100)' },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const workspace = createWorkspace(context.workspaceRoot);
      const query = String(input.query ?? '');
      if (!query) {
        return { ok: false, output: '', error: 'Search query cannot be empty.' };
      }

      const startPath = typeof input.path === 'string' && input.path.trim() ? input.path : '.';
      const useRegex = Boolean(input.regex);
      const caseSensitive = Boolean(input.caseSensitive);
      const maxResults =
        typeof input.maxResults === 'number' && input.maxResults > 0
          ? Math.min(500, Math.floor(input.maxResults))
          : 100;

      let pattern: RegExp | null = null;
      if (useRegex) {
        try {
          pattern = new RegExp(query, caseSensitive ? '' : 'i');
        } catch (err: unknown) {
          return {
            ok: false,
            output: '',
            error: `Invalid regex: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }

      const entries = await walkWorkspaceEntries(workspace, startPath, {
        recursive: true,
        maxEntries: 2000,
      });

      const matches: string[] = [];
      const needle = caseSensitive ? query : query.toLowerCase();

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        if (matches.length >= maxResults) break;

        let stat;
        try {
          stat = await fs.stat(entry.absolutePath);
        } catch {
          continue;
        }
        if (stat.size > MAX_FILE_BYTES) continue;

        let content: string;
        try {
          content = await fs.readFile(entry.absolutePath, 'utf8');
        } catch {
          continue;
        }
        if (content.includes('\0')) continue;

        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          if (matches.length >= maxResults) break;
          const line = lines[i]!;
          const matched = pattern
            ? pattern.test(line)
            : (caseSensitive ? line : line.toLowerCase()).includes(needle);
          if (matched) {
            matches.push(`${entry.relativePath}:${i + 1}: ${line.trimEnd()}`);
          }
        }
      }

      return {
        ok: true,
        output: matches.join('\n') || 'No matches found.',
        metadata: { count: matches.length },
      };
    },
  };
}
