import pc from 'picocolors';

export interface BoxOptions {
  width?: number;
  padding?: number;
  borderColor?: (str: string) => string;
  badgeColor?: (str: string) => string;
  showLineNumbers?: boolean;
  overflow?: 'wrap' | 'truncate';
}

const ANSI_ESC = String.fromCharCode(27);
const ANSI_REGEX = new RegExp(`${ANSI_ESC}\\[[0-9;]*m`, 'g');
const ANSI_TOKEN_REGEX = new RegExp(`(${ANSI_ESC}\\[[0-9;]*m)`, 'g');

export function stripAnsi(str: string): string {
  return str.replace(ANSI_REGEX, '');
}

export function visibleLength(str: string): number {
  return stripAnsi(str).length;
}

export function getTerminalWidth(preferredWidth?: number): number {
  if (preferredWidth && preferredWidth > 20) {
    return preferredWidth;
  }
  const columns = process.stdout.columns || 80;
  return Math.max(40, Math.min(columns - 4, 90));
}

export function renderBoxHeader(title = '', options: BoxOptions = {}): string {
  const width = getTerminalWidth(options.width);
  const color = options.borderColor || pc.dim;
  const badgeColor = options.badgeColor || pc.cyan;

  if (!title) {
    return color(`╭${'─'.repeat(Math.max(0, width - 2))}╮`);
  }

  const cleanTitle = stripAnsi(title);
  const prefix = '── ';
  const suffix = ' ';
  const used = 1 + prefix.length + cleanTitle.length + suffix.length + 1;
  const remaining = Math.max(2, width - used);

  return (
    color('╭' + prefix) +
    badgeColor(pc.bold(title)) +
    color(suffix + '─'.repeat(remaining) + '╮')
  );
}

function sliceAnsi(str: string, maxVisible: number): string {
  if (maxVisible <= 0) return '';
  const parts = str.split(ANSI_TOKEN_REGEX);
  let visible = 0;
  let out = '';
  let sawAnsi = false;

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith(ANSI_ESC)) {
      sawAnsi = true;
      out += part;
      continue;
    }
    for (const ch of part) {
      if (visible >= maxVisible) {
        return sawAnsi ? `${out}${ANSI_ESC}[0m` : out;
      }
      out += ch;
      visible += 1;
    }
  }
  return out;
}

function wrapAnsi(str: string, maxVisible: number): string[] {
  if (maxVisible <= 0) return [''];
  const parts = str.split(ANSI_TOKEN_REGEX);
  const lines: string[] = [];
  let current = '';
  let visible = 0;
  let activeCodes: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith(ANSI_ESC)) {
      if (part === `${ANSI_ESC}[0m`) {
        activeCodes = [];
      } else {
        activeCodes.push(part);
      }
      current += part;
      continue;
    }

    for (const ch of part) {
      if (visible >= maxVisible) {
        lines.push(activeCodes.length > 0 ? `${current}${ANSI_ESC}[0m` : current);
        current = activeCodes.join('');
        visible = 0;
      }
      current += ch;
      visible += 1;
    }
  }

  lines.push(activeCodes.length > 0 ? `${current}${ANSI_ESC}[0m` : current);
  return lines;
}

export function renderBoxLine(
  content: string,
  lineNumber?: number,
  options: BoxOptions = {}
): string {
  const width = getTerminalWidth(options.width);
  const color = options.borderColor || pc.dim;
  const pad = options.padding ?? 2;
  const overflow = options.overflow ?? 'wrap';

  let linePrefix = ' '.repeat(pad);
  if (options.showLineNumbers && lineNumber !== undefined) {
    const numStr = String(lineNumber).padStart(3, ' ');
    linePrefix = ` ${pc.dim(numStr)} │ `;
  }

  const prefixVisibleLen = visibleLength(linePrefix);
  const contentVisibleLen = visibleLength(content);
  const interiorWidth = Math.max(10, width - 2);
  const available = Math.max(4, interiorWidth - prefixVisibleLen);

  const formatRow = (prefix: string, rowContent: string): string => {
    const rowLen = visibleLength(prefix) + visibleLength(rowContent);
    const trailingSpaces = Math.max(0, interiorWidth - rowLen);
    return color('│') + prefix + rowContent + ' '.repeat(trailingSpaces) + color('│');
  };

  if (contentVisibleLen <= available) {
    return formatRow(linePrefix, content);
  }

  if (overflow === 'truncate') {
    const truncated =
      available > 1 ? `${sliceAnsi(content, available - 1)}…` : sliceAnsi(content, available);
    return formatRow(linePrefix, truncated);
  }

  const wrapped = wrapAnsi(content, available);
  const continuationPrefix = ' '.repeat(prefixVisibleLen);
  return wrapped
    .map((segment, index) => formatRow(index === 0 ? linePrefix : continuationPrefix, segment))
    .join('\n');
}

export function renderBoxDivider(options: BoxOptions = {}): string {
  const width = getTerminalWidth(options.width);
  const color = options.borderColor || pc.dim;
  return color(`├${'─'.repeat(Math.max(0, width - 2))}┤`);
}

export function renderBoxFooter(options: BoxOptions = {}): string {
  const width = getTerminalWidth(options.width);
  const color = options.borderColor || pc.dim;
  return color(`╰${'─'.repeat(Math.max(0, width - 2))}╯`);
}

export function renderFramedBox(
  lines: string[],
  title = '',
  options: BoxOptions = {}
): string {
  const parts: string[] = [];
  parts.push(renderBoxHeader(title, options));

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined) continue;
    parts.push(renderBoxLine(line, i + 1, options));
  }

  parts.push(renderBoxFooter(options));
  return parts.join('\n');
}
