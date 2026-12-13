/**
 * JSON Schema subset used to describe tool parameters to LLM providers.
 */
export interface JsonSchema {
  type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'null';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: Array<string | number | boolean | null>;
  additionalProperties?: boolean;
}

/**
 * Provider-facing tool contract (name, description, JSON Schema parameters).
 */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export type ToolRisk = 'read' | 'write' | 'execute';

export interface ToolExecutionContext {
  workspaceRoot: string;
  callId: string;
  signal?: AbortSignal;
}

export interface ToolResult {
  ok: boolean;
  output: string;
  error?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Executable tool. The registry stores these; adapters only receive `definition`.
 */
export interface Tool {
  definition: ToolDefinition;
  risk: ToolRisk;
  execute(input: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}
