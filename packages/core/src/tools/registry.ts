import { Tool, ToolDefinition } from '../types/tool.js';

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  public register(tool: Tool): void {
    const name = tool.definition.name;
    if (this.tools.has(name)) {
      throw new Error(`Tool '${name}' is already registered.`);
    }
    this.tools.set(name, tool);
  }

  public get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  public list(): Tool[] {
    return [...this.tools.values()];
  }

  public definitions(): ToolDefinition[] {
    return this.list().map((tool) => tool.definition);
  }
}
