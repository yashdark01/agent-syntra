import { ToolCall } from '../types/tool.js';

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export class DuplicateCallDetector {
  private readonly counts = new Map<string, number>();

  constructor(private readonly maxOccurrences = 3) {}

  public record(call: ToolCall): boolean {
    const signature = `${call.name}:${stableStringify(call.arguments)}`;
    const nextCount = (this.counts.get(signature) ?? 0) + 1;
    this.counts.set(signature, nextCount);
    return nextCount > this.maxOccurrences;
  }

  public reset(): void {
    this.counts.clear();
  }
}
