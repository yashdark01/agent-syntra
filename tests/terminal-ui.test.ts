import { describe, it, expect, vi } from 'vitest';
import {
  StreamingMarkdownFormatter,
  formatFullMarkdown,
} from '../apps/cli/src/ui/markdown-formatter.js';
import { renderBoxLine, stripAnsi, visibleLength } from '../apps/cli/src/ui/box-frame.js';
import { highlightCodeLine } from '../apps/cli/src/ui/code-highlighter.js';
import { TerminalInput } from '../apps/cli/src/ui/terminal-input.js';

describe('terminal-ui', () => {
  it('streams prose words immediately without waiting for a newline', () => {
    const chunks: string[] = [];
    const formatter = new StreamingMarkdownFormatter((text) => chunks.push(text), {
      liveStreamProse: true,
      ttyCodeRedraw: false,
    });

    formatter.processDelta('Hello ');
    expect(chunks.join('')).toBe('Hello ');

    formatter.processDelta('world');
    expect(chunks.join('')).toBe('Hello world');

    formatter.processDelta('\n');
    formatter.flush();
    expect(chunks.join('')).toBe('Hello world\n');
  });

  it('frames fenced code blocks and highlights syntax tokens', () => {
    const output = stripAnsi(
      formatFullMarkdown('Intro line\n\n```ts\nconst x = 42;\n```\n')
    );

    expect(output).toContain('╭── ts');
    expect(output).toContain('const x = 42;');
    expect(output).toContain('╰');
  });

  it('strips ANSI sequences cleanly when measuring visible length', () => {
    const colored = highlightCodeLine('const ok = true;', 'ts');
    const clean = stripAnsi(colored);
    expect(clean).toBe('const ok = true;');
    expect(visibleLength(colored)).toBe(clean.length);
  });

  it('preserves right box borders when truncating or wrapping long lines', () => {
    const truncated = stripAnsi(
      renderBoxLine('workspace    /very/long/path/that/would/otherwise/overflow/the/box/border', undefined, {
        width: 40,
        overflow: 'truncate',
      })
    );
    expect(truncated.endsWith('│')).toBe(true);
    expect(truncated.length).toBe(40);
    expect(truncated).toContain('…');

    const wrapped = stripAnsi(
      renderBoxLine('const longLine = "abcdefghijklmnopqrstuvwxyz0123456789";', undefined, {
        width: 36,
        overflow: 'wrap',
      })
    ).split('\n');
    expect(wrapped.length).toBeGreaterThan(1);
    for (const row of wrapped) {
      expect(row.length).toBe(36);
      expect(row.endsWith('│')).toBe(true);
    }
  });

  it('pauses stdin on close() and routes non-TTY /exit through SlashCommandHandler', async () => {
    const pauseSpy = vi.spyOn(process.stdin, 'pause').mockImplementation(() => process.stdin);
    const input = new TerminalInput();
    vi.spyOn(input, 'ask').mockResolvedValue('/exit');

    const result = await input.askChat();
    expect(result).toEqual({ text: '/exit', exit: false });

    input.close();
    expect(pauseSpy).toHaveBeenCalled();
    pauseSpy.mockRestore();
  });
});
