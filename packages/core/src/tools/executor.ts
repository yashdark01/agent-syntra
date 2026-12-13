import { PermissionAuthorizer } from '../permissions/types.js';
import { ToolCall, ToolExecutionContext, ToolResult } from '../types/tool.js';
import { ToolRegistry } from './registry.js';

export class ToolExecutor {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly authorizer?: PermissionAuthorizer
  ) {}

  public async execute(call: ToolCall, context: ToolExecutionContext): Promise<ToolResult> {
    const tool = this.registry.get(call.name);
    if (!tool) {
      return { ok: false, output: '', error: `Unknown tool '${call.name}'.` };
    }

    const missing = (tool.definition.parameters.required ?? []).filter(
      (key) => call.arguments[key] === undefined
    );
    if (missing.length > 0) {
      return {
        ok: false,
        output: '',
        error: `Missing required argument(s): ${missing.join(', ')}.`,
      };
    }

    if (this.authorizer) {
      const decision = await this.authorizer.authorize({
        toolName: tool.definition.name,
        risk: tool.risk,
        input: call.arguments,
      });
      if (decision === 'deny') {
        return { ok: false, output: '', error: `Permission denied for tool '${call.name}'.` };
      }
    }

    try {
      return await tool.execute(call.arguments, context);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, output: '', error: message };
    }
  }
}
