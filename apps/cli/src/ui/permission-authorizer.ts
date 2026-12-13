import pc from 'picocolors';
import { InteractiveDecision, PermissionPrompt, PermissionRequest } from '@syntra/core';
import { InputCancelledError, TerminalInput } from './terminal-input.js';

function summarizeInput(request: PermissionRequest): string {
  const pathArg = request.input.path;
  const cmdArg = request.input.command;
  if (typeof cmdArg === 'string' && cmdArg.trim()) {
    return cmdArg.trim();
  }
  if (typeof pathArg === 'string' && pathArg.trim()) {
    return pathArg.trim();
  }
  const serialized = JSON.stringify(request.input);
  return serialized.length > 80 ? `${serialized.slice(0, 77)}...` : serialized;
}

export class TerminalPermissionPrompt implements PermissionPrompt {
  constructor(private readonly input: TerminalInput) {}

  public async prompt(request: PermissionRequest): Promise<InteractiveDecision> {
    const riskBadge =
      request.risk === 'execute'
        ? pc.red(`[${request.risk}]`)
        : pc.yellow(`[${request.risk}]`);
    const summary = summarizeInput(request);

    console.log();
    console.log(
      `${pc.cyan('◆ Permission required')} ${riskBadge} ${pc.bold(request.toolName)}`
    );
    if (summary) {
      console.log(`  ${pc.dim(summary)}`);
    }

    try {
      return await this.input.select<InteractiveDecision>(
        `Allow ${request.toolName}?`,
        [
          { label: 'Allow once', value: 'allow_once' },
          { label: 'Allow for this session', value: 'allow_session' },
          { label: 'Deny', value: 'deny' },
        ],
        0
      );
    } catch (err: unknown) {
      if (err instanceof InputCancelledError) {
        return 'deny';
      }
      throw err;
    }
  }
}
