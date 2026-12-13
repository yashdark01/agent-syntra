import { Tool } from '../../types/tool.js';

export function createEchoTool(): Tool {
  return {
    risk: 'read',
    definition: {
      name: 'echo',
      description: 'Return the provided text unchanged. Offline test tool.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Text to echo' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
    async execute(input) {
      return { ok: true, output: String(input.text ?? '') };
    },
  };
}
