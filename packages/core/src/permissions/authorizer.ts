import { PermissionAuthorizer, PermissionDecision, PermissionRequest } from './types.js';

export type InteractiveDecision = 'allow_once' | 'allow_session' | 'deny';

export interface PermissionPrompt {
  prompt(request: PermissionRequest): Promise<InteractiveDecision>;
}

export class StaticPermissionAuthorizer implements PermissionAuthorizer {
  constructor(private readonly decision: PermissionDecision) {}

  public async authorize(_request: PermissionRequest): Promise<PermissionDecision> {
    return this.decision;
  }
}
