import { ToolRisk } from '../types/tool.js';

export type PermissionDecision = 'allow' | 'deny';

export interface PermissionRequest {
  toolName: string;
  risk: ToolRisk;
  input: Record<string, unknown>;
}

export interface PermissionAuthorizer {
  authorize(request: PermissionRequest): Promise<PermissionDecision>;
}
