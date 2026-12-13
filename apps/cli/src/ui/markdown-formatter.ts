import pc from 'picocolors';
import { highlightCodeLine } from './code-highlighter.js';
import { renderBoxHeader, renderBoxLine, renderBoxFooter } from './box-frame.js';

export function formatInlineMarkdown(text: string): string {
  if (!text) return '';

  let formatted = text.replace(/`([^`]+)`/g, (_, code) => {
    return pc.bold(pc.cyan(` ${code} `));
  });

  formatted = formatted.replace(/\*\*([^*]+)\*\*/g, (_, content) => {
    return pc.bold(content);
  });
  formatted = formatted.replace(/__([^_]+)__/g, (_, content) => {
    return pc.bold(content);
  });

  formatted = formatted.replace(/(^|[^*])\*([^*]+)\*/g, (_, prefix, content) => {
    return prefix + pc.italic(content);
  });

  formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    return pc.cyan(label) + pc.dim(` (${url})`);
  });

  return formatted;
}

export function formatMarkdownLine(line: string): string {
  const trimmed = line.trim();

  if (!trimmed) {
    return '';
  }

  if (line.startsWith('# ')) {
    return '\n' + pc.bold(pc.cyan('◆ ' + line.slice(2).trim())) + '\n';
  }

  if (line.startsWith('## ')) {
    return '\n' + pc.bold(pc.blue('■ ' + line.slice(3).trim()));
  }

  if (line.startsWith('### ')) {
    return '\n' + pc.bold(pc.magenta('▲ ' + line.slice(4).trim()));
  }

  if (/^#{4,6}\s/.test(line)) {
    const text = line.replace(/^#{4,6}\s+/, '');
    return pc.bold(pc.white(text));
  }

  if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
    const cols = process.stdout.columns || 80;
    return pc.dim('─'.repeat(Math.max(20, Math.min(cols - 4, 70))));
  }

  if (line.startsWith('> ') || line === '>') {
    const quote = line.slice(1).trim();
    return pc.dim('│ ') + pc.italic(formatInlineMarkdown(quote));
  }

  const ulMatch = line.match(/^(\s*)([-*+])\s+(.+)$/);
  if (ulMatch?.[1] !== undefined && ulMatch[3] !== undefined) {
    const indent = ulMatch[1];
    const itemContent = ulMatch[3];
    return `${indent}${pc.cyan('•')} ${formatInlineMarkdown(itemContent)}`;
  }

  const olMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
  if (olMatch?.[1] !== undefined && olMatch[2] !== undefined && olMatch[3] !== undefined) {
    const indent = olMatch[1];
    const num = olMatch[2];
    const itemContent = olMatch[3];
    return `${indent}${pc.dim(num + '.')} ${formatInlineMarkdown(itemContent)}`;
  }

  return formatInlineMarkdown(line);
}

export interface StreamingMarkdownOptions {
  /** Emit prose chunks immediately instead of waiting for newline boundaries. */
  liveStreamProse?: boolean;
  /** Redraw active code lines in-place on TTY terminals as chunks arrive. */
  ttyCodeRedraw?: boolean;
}

function isPotentialBlockStart(buffer: string): boolean {
  const trimmedStart = buffer.trimStart();
  if (!trimmedStart) {
    return true;
  }
  if (trimmedStart.startsWith('`')) {
    return trimmedStart.length <= 3 || trimmedStart.startsWith('```');
  }
  if (/^#{1,6}$/.test(trimmedStart)) {
    return true;
  }
  if (
    trimmedStart === '>' ||
    trimmedStart === '-' ||
    trimmedStart === '*' ||
    trimmedStart === '+' ||
    trimmedStart === '--' ||
    trimmedStart === '**' ||
    trimmedStart === '__' ||
    trimmedStart === '_'
  ) {
    return true;
  }
  if (/^\d+$/.test(trimmedStart)) {
    return true;
  }
  return false;
}

function isPotentialClosingFence(buffer: string): boolean {
  const trimmed = buffer.trim();
  if (!trimmed) return true;
  if (trimmed === '`' || trimmed === '``' || trimmed === '```') {
    return true;
  }
  return false;
}

export class StreamingMarkdownFormatter {
  private buffer = '';
  private inCodeBlock = false;
  private currentLanguage = '';
  private codeLineNumber = 1;
  private streamedLineActive = false;
  private codeLineDrawn = false;
  private readonly liveStreamProse: boolean;
  private readonly ttyCodeRedraw: boolean;

  constructor(
    private onOutput: (text: string) => void,
    options: StreamingMarkdownOptions = {}
  ) {
    this.liveStreamProse = options.liveStreamProse ?? false;
    this.ttyCodeRedraw = options.ttyCodeRedraw ?? false;
  }

  public processDelta(delta: string): void {
    if (!delta) return;
    this.buffer += delta;

    let newlineIndex: number;
    while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      this.finishLine(line);
    }

    if (this.buffer.length === 0) {
      return;
    }

    if (this.inCodeBlock) {
      if (this.ttyCodeRedraw && !isPotentialClosingFence(this.buffer)) {
        const highlighted = highlightCodeLine(this.buffer, this.currentLanguage);
        const boxLine = renderBoxLine(highlighted, this.codeLineNumber, {
          showLineNumbers: false,
          padding: 2,
          borderColor: pc.dim,
        });
        this.onOutput(`\r\x1b[2K${boxLine}`);
        this.codeLineDrawn = true;
      }
      return;
    }

    if (this.liveStreamProse) {
      if (this.streamedLineActive) {
        this.onOutput(this.buffer);
        this.buffer = '';
      } else if (!isPotentialBlockStart(this.buffer)) {
        const trimmedStart = this.buffer.trimStart();
        const prefixHandled =
          /^#{1,6}\s/.test(trimmedStart) ||
          trimmedStart.startsWith('> ') ||
          /^[-*+]\s/.test(trimmedStart) ||
          /^\d+\.\s/.test(trimmedStart) ||
          /^(?:---|\*\*\*|___)\s*$/.test(trimmedStart);

        if (!prefixHandled) {
          this.onOutput(this.buffer);
          this.buffer = '';
          this.streamedLineActive = true;
        }
      }
    }
  }

  private finishLine(rawLine: string): void {
    if (this.streamedLineActive) {
      this.onOutput(rawLine + '\n');
      this.streamedLineActive = false;
      return;
    }

    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      if (!this.inCodeBlock) {
        this.inCodeBlock = true;
        this.currentLanguage = trimmed.slice(3).trim() || 'code';
        this.codeLineNumber = 1;
        this.codeLineDrawn = false;
        const header = renderBoxHeader(this.currentLanguage, {
          borderColor: pc.dim,
          badgeColor: pc.cyan,
        });
        this.onOutput('\n' + header + '\n');
      } else {
        if (this.codeLineDrawn) {
          this.onOutput('\r\x1b[2K');
          this.codeLineDrawn = false;
        }
        this.inCodeBlock = false;
        const footer = renderBoxFooter({ borderColor: pc.dim });
        this.onOutput(footer + '\n\n');
        this.currentLanguage = '';
      }
      return;
    }

    if (this.inCodeBlock) {
      const highlighted = highlightCodeLine(rawLine, this.currentLanguage);
      const boxLine = renderBoxLine(highlighted, this.codeLineNumber++, {
        showLineNumbers: false,
        padding: 2,
        borderColor: pc.dim,
      });
      const prefix = this.codeLineDrawn ? '\r\x1b[2K' : '';
      this.codeLineDrawn = false;
      this.onOutput(prefix + boxLine + '\n');
    } else {
      const formatted = formatMarkdownLine(rawLine);
      this.onOutput(formatted + '\n');
    }
  }

  public flush(): void {
    if (this.buffer.length > 0) {
      const remaining = this.buffer;
      this.buffer = '';

      if (this.streamedLineActive) {
        this.onOutput(remaining);
        this.streamedLineActive = false;
      } else if (remaining.trim().startsWith('```')) {
        if (this.inCodeBlock) {
          if (this.codeLineDrawn) {
            this.onOutput('\r\x1b[2K');
            this.codeLineDrawn = false;
          }
          this.inCodeBlock = false;
          this.onOutput(renderBoxFooter({ borderColor: pc.dim }) + '\n\n');
        }
      } else if (this.inCodeBlock) {
        const highlighted = highlightCodeLine(remaining, this.currentLanguage);
        const boxLine = renderBoxLine(highlighted, this.codeLineNumber++, {
          showLineNumbers: false,
          padding: 2,
          borderColor: pc.dim,
        });
        const prefix = this.codeLineDrawn ? '\r\x1b[2K' : '';
        this.codeLineDrawn = false;
        this.onOutput(prefix + boxLine + '\n');
      } else {
        this.onOutput(formatMarkdownLine(remaining));
      }
    }

    if (this.inCodeBlock) {
      this.inCodeBlock = false;
      this.codeLineDrawn = false;
      this.onOutput(renderBoxFooter({ borderColor: pc.dim }) + '\n\n');
    }
    this.streamedLineActive = false;
  }

  public reset(): void {
    this.buffer = '';
    this.inCodeBlock = false;
    this.currentLanguage = '';
    this.codeLineNumber = 1;
    this.streamedLineActive = false;
    this.codeLineDrawn = false;
  }
}

export function formatFullMarkdown(markdown: string): string {
  let output = '';
  const formatter = new StreamingMarkdownFormatter((text) => {
    output += text;
  });
  formatter.processDelta(markdown);
  formatter.flush();
  return output;
}
