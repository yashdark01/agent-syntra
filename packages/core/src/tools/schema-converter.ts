import { JsonSchema, ToolDefinition } from '../types/tool.js';

export function toOpenAIFunction(definition: ToolDefinition): {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: JsonSchema;
  };
} {
  return {
    type: 'function',
    function: {
      name: definition.name,
      description: definition.description,
      parameters: definition.parameters,
    },
  };
}

export function toAnthropicTool(definition: ToolDefinition): {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, JsonSchema>;
    required?: string[];
    additionalProperties?: boolean;
  };
} {
  return {
    name: definition.name,
    description: definition.description,
    input_schema: {
      type: 'object',
      properties: definition.parameters.properties ?? {},
      ...(definition.parameters.required ? { required: definition.parameters.required } : {}),
      ...(definition.parameters.additionalProperties !== undefined
        ? { additionalProperties: definition.parameters.additionalProperties }
        : {}),
    },
  };
}

export function toGeminiFunctionDeclaration(definition: ToolDefinition): {
  name: string;
  description: string;
  parametersJsonSchema: JsonSchema;
} {
  return {
    name: definition.name,
    description: definition.description,
    parametersJsonSchema: definition.parameters,
  };
}
