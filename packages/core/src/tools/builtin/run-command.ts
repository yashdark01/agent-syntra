import { spawn } from 'node:child_process';
import { redactString } from '@syntra/shared';
import { Tool } from '../../types/tool.js';
import { createWorkspace, resolveSafeWorkspacePath } from '../../workspace/boundary.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_BYTES = 64 * 1024;

export function createRunCommandTool(): Tool {
  return {
    risk: 'execute',
    definition: {
      name: 'run_command',
      description: 'Execute a shell command inside the workspace root with timeout and output limits.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to execute' },
          cwd: { type: 'string', description: 'Optional workspace-relative working directory' },
          timeoutMs: {
            type: 'integer',
            description: 'Execution timeout in milliseconds (default 30000, max 120000)',
          },
        },
        required: ['command'],
        additionalProperties: false,
      },
    },
    async execute(input, context) {
      const command = String(input.command ?? '').trim();
      if (!command) {
        return { ok: false, output: '', error: 'Command cannot be empty.' };
      }

      const workspace = createWorkspace(context.workspaceRoot);
      const cwdRel = typeof input.cwd === 'string' && input.cwd.trim() ? input.cwd : '.';
      const resolvedCwd = await resolveSafeWorkspacePath(workspace, cwdRel);
      const timeoutMs =
        typeof input.timeoutMs === 'number' && input.timeoutMs > 0
          ? Math.min(MAX_TIMEOUT_MS, Math.floor(input.timeoutMs))
          : DEFAULT_TIMEOUT_MS;

      return new Promise((resolve) => {
        const child = spawn(command, {
          cwd: resolvedCwd.absolute,
          shell: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let stdout = '';
        let stderr = '';
        let truncated = false;
        let finished = false;

        const appendBounded = (current: string, chunk: Buffer): string => {
          if (stdout.length + stderr.length >= MAX_OUTPUT_BYTES) {
            truncated = true;
            return current;
          }
          const remaining = MAX_OUTPUT_BYTES - (stdout.length + stderr.length);
          const text = chunk.toString('utf8');
          if (text.length > remaining) {
            truncated = true;
            return current + text.slice(0, remaining);
          }
          return current + text;
        };

        child.stdout.on('data', (chunk: Buffer) => {
          stdout = appendBounded(stdout, chunk);
        });
        child.stderr.on('data', (chunk: Buffer) => {
          stderr = appendBounded(stderr, chunk);
        });

        const cleanup = () => {
          clearTimeout(timer);
          context.signal?.removeEventListener('abort', onAbort);
        };

        const timer = setTimeout(() => {
          if (finished) return;
          finished = true;
          child.kill('SIGTERM');
          cleanup();
          resolve({
            ok: false,
            output: redactString(stdout),
            error: `Command timed out after ${timeoutMs}ms.`,
          });
        }, timeoutMs);

        const onAbort = () => {
          if (finished) return;
          finished = true;
          child.kill('SIGTERM');
          cleanup();
          resolve({
            ok: false,
            output: redactString(stdout),
            error: 'Command execution aborted.',
          });
        };

        if (context.signal?.aborted) {
          onAbort();
          return;
        }
        context.signal?.addEventListener('abort', onAbort, { once: true });

        child.on('error', (err) => {
          if (finished) return;
          finished = true;
          cleanup();
          resolve({
            ok: false,
            output: redactString(stdout),
            error: redactString(err.message),
          });
        });

        child.on('close', (code) => {
          if (finished) return;
          finished = true;
          cleanup();
          const combined = [stdout.trimEnd(), stderr.trimEnd()].filter(Boolean).join('\n');
          const safeOutput = redactString(
            truncated ? `${combined}\n[output truncated at 64KB]` : combined
          );
          if (code === 0) {
            resolve({
              ok: true,
              output: safeOutput || '(command exited with code 0)',
              metadata: { exitCode: 0, cwd: resolvedCwd.relative },
            });
          } else {
            resolve({
              ok: false,
              output: safeOutput,
              error: `Command exited with code ${code ?? 'unknown'}.`,
              metadata: { exitCode: code ?? null, cwd: resolvedCwd.relative },
            });
          }
        });
      });
    },
  };
}
