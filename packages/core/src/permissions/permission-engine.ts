import { PermissionPrompt } from './authorizer.js';
import { PermissionAuthorizer, PermissionDecision, PermissionRequest } from './types.js';

export interface PermissionEngineOptions {
  /** Automatically permit read-only tools without prompting. Default true. */
  autoAllowRead?: boolean;
  /** Pre-approved tool names for this session. */
  sessionAllowedTools?: string[];
  /** Interactive prompt used for write/execute tools when not pre-approved. */
  prompt?: PermissionPrompt;
}

export class PermissionEngine implements PermissionAuthorizer {
  private readonly autoAllowRead: boolean;
  private readonly sessionAllowed: Set<string>;
  private readonly prompt?: PermissionPrompt;

  constructor(options: PermissionEngineOptions = {}) {
    this.autoAllowRead = options.autoAllowRead ?? true;
    this.sessionAllowed = new Set(options.sessionAllowedTools ?? []);
    this.prompt = options.prompt;
  }

  public allowForSession(toolName: string): void {
    this.sessionAllowed.add(toolName);
  }

  public isAllowedForSession(toolName: string): boolean {
    return this.sessionAllowed.has(toolName);
  }

  public async authorize(request: PermissionRequest): Promise<PermissionDecision> {
    if (this.autoAllowRead && request.risk === 'read') {
      return 'allow';
    }

    if (this.sessionAllowed.has(request.toolName)) {
      return 'allow';
    }

    if (!this.prompt) {
      return 'deny';
    }

    const decision = await this.prompt.prompt(request);
    if (decision === 'allow_session') {
      this.sessionAllowed.add(request.toolName);
      return 'allow';
    }
    return decision === 'allow_once' ? 'allow' : 'deny';
  }
}
