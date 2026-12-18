import pc from 'picocolors';

export type MarkKind = 'ok' | 'warn' | 'fail' | 'info';

export interface FormatterOptions {
  /** Emit ANSI colour codes. */
  color: boolean;
  /** Terminal width in columns, used as the default for wrap and table. */
  width: number;
  /** Use Unicode marks instead of the plain ASCII fallback. */
  unicode: boolean;
}

export interface TableOptions {
  /** Spaces between columns (default 2). */
  gap?: number;
  /** Maximum total width; the last column is wrapped to fit. */
  width?: number;
}

export interface Formatter {
  heading(text: string): string;
  label(text: string): string;
  dim(text: string): string;
  mark(kind: MarkKind): string;
  table(rows: readonly (readonly string[])[], options?: TableOptions): string;
  wrap(text: string, width?: number, indent?: number): string;
  /** Draws the lines in a box with an optional title; long lines wrap to fit `width`. */
  box(lines: readonly string[], title?: string, width?: number): string;
}

const DEFAULT_WIDTH = 80;

const UNICODE_MARKS: Record<MarkKind, string> = { ok: '✓', warn: '!', fail: '✗', info: 'i' };
const PLAIN_MARKS: Record<MarkKind, string> = {
  ok: '[ok]',
  warn: '[warn]',
  fail: '[fail]',
  info: '[info]',
};

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

/** Visible length of a string, ignoring ANSI escape sequences. */
function visibleLength(text: string): number {
  return Array.from(text.replace(ANSI, '')).length;
}

/** Terminal width: the stdout columns on a TTY, otherwise 80. */
export function termWidth(): number {
  const { isTTY, columns } = process.stdout;
  return isTTY && typeof columns === 'number' && columns > 0 ? columns : DEFAULT_WIDTH;
}

/** Wraps at spaces and, unlike wrapText, splits a word that is longer than the line. */
function hardWrap(text: string, room: number): string[] {
  return wrapText(text, room, 0)
    .split('\n')
    .flatMap((line) => {
      const chars = Array.from(line);
      const parts: string[] = [];
      for (let i = 0; i < chars.length; i += room) parts.push(chars.slice(i, i + room).join(''));
      return parts.length === 0 ? [''] : parts;
    });
}

function wrapText(text: string, width: number, indent: number): string {
  const pad = ' '.repeat(Math.max(0, indent));
  const room = Math.max(1, width - pad.length);
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter((word) => word !== '');
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      if (current === '') current = word;
      else if (visibleLength(current) + 1 + visibleLength(word) <= room) current += ` ${word}`;
      else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines.map((line) => (line === '' ? '' : pad + line)).join('\n');
}

export function createFormatter(options: FormatterOptions): Formatter {
  const colors = pc.createColors(options.color);
  const marks = options.unicode ? UNICODE_MARKS : PLAIN_MARKS;
  const markColor: Record<MarkKind, (text: string) => string> = {
    ok: colors.green,
    warn: colors.yellow,
    fail: colors.red,
    info: colors.cyan,
  };

  const wrap = (text: string, width: number = options.width, indent = 0): string =>
    wrapText(text, width, indent);

  return {
    heading: (text) => colors.bold(text),
    label: (text) => colors.cyan(text),
    dim: (text) => colors.dim(text),
    mark: (kind) => markColor[kind](marks[kind]),
    wrap,
    box(lines, title, width = options.width) {
      const edge = options.unicode
        ? { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' }
        : { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' };
      const head = title === undefined ? '' : ` ${title} `;
      const room = Math.max(10, width - 4);
      const fitted = lines.flatMap((line) => hardWrap(line, room));
      const inner = Math.max(visibleLength(head) + 2, ...fitted.map((l) => visibleLength(l) + 2));
      const top = edge.tl + head + edge.h.repeat(inner - visibleLength(head)) + edge.tr;
      const body = fitted.map(
        (l) => `${edge.v} ${l}${' '.repeat(inner - visibleLength(l) - 1)}${edge.v}`,
      );
      return [top, ...body, edge.bl + edge.h.repeat(inner) + edge.br].join('\n');
    },
    table(rows, { gap = 2, width = options.width }: TableOptions = {}) {
      if (rows.length === 0) return '';
      const columns = Math.max(...rows.map((row) => row.length));
      const widths = Array.from({ length: columns }, (_, i) =>
        Math.max(0, ...rows.map((row) => visibleLength(row[i] ?? ''))),
      );
      const last = columns - 1;
      const lead = widths.slice(0, last).reduce((sum, w) => sum + w + gap, 0);
      const lastRoom = Math.max(10, width - lead);
      const out: string[] = [];
      for (const row of rows) {
        const cells = row.slice(0, last).map((cell, i) => {
          const fill = ' '.repeat((widths[i] ?? 0) - visibleLength(cell));
          return cell + fill + ' '.repeat(gap);
        });
        const prefix = cells.join('');
        const tail = row[last] ?? '';
        const tailLines = (
          visibleLength(tail) > lastRoom ? wrapText(tail, lastRoom, 0) : tail
        ).split('\n');
        // Short rows (fewer cells than columns) still need their gaps filled.
        const head =
          row.length <= last ? prefix + ' '.repeat(lead - visibleLength(prefix)) : prefix;
        tailLines.forEach((line, n) => {
          out.push((n === 0 ? head : ' '.repeat(lead)) + line);
        });
      }
      return out.map((line) => line.trimEnd()).join('\n');
    },
  };
}

function unicodeSupported(): boolean {
  return (
    Boolean(process.stdout.isTTY) &&
    process.env['NO_COLOR'] === undefined &&
    process.env['TERM'] !== 'dumb'
  );
}

/** Formatter bound to the current process: colour follows picocolors detection. */
export function defaultFormatter(): Formatter {
  return createFormatter({
    color: pc.isColorSupported,
    width: termWidth(),
    unicode: unicodeSupported(),
  });
}
