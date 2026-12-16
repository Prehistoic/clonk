import { diffIndices } from 'node-diff3';

/** Marks a final line that has no trailing newline, so "a" and "a\n" differ like they do in git. */
const NO_EOL = '\u0000';

function toLines(text: string): string[] {
  if (text === '') return [];
  const endsWithNewline = text.endsWith('\n');
  const lines = (endsWithNewline ? text.slice(0, -1) : text).split('\n');
  if (!endsWithNewline) lines[lines.length - 1] += NO_EOL;
  return lines;
}

function emit(prefix: string, line: string): string {
  return line.endsWith(NO_EOL)
    ? `${prefix}${line.slice(0, -1)}\n\\ No newline at end of file`
    : `${prefix}${line}`;
}

function range(start: number, length: number): string {
  if (length === 1) return `${start + 1}`;
  return `${length === 0 ? start : start + 1},${length}`;
}

export interface DiffOptions {
  oldLabel: string;
  newLabel: string;
  /** Lines of unchanged context around each change. Defaults to 3. */
  context?: number;
}

/** A git-style unified diff, or an empty string when the two texts are identical. */
export function unifiedDiff(oldText: string, newText: string, options: DiffOptions): string {
  if (oldText === newText) return '';
  const context = options.context ?? 3;
  const a = toLines(oldText);
  const b = toLines(newText);
  const chunks = diffIndices(a, b);

  // Group chunks that are close enough for their context to touch.
  const groups: (typeof chunks)[] = [];
  for (const chunk of chunks) {
    const last = groups[groups.length - 1];
    const previous = last?.[last.length - 1];
    if (last !== undefined && previous !== undefined) {
      const gap = chunk.buffer1[0] - (previous.buffer1[0] + previous.buffer1[1]);
      if (gap <= context * 2) {
        last.push(chunk);
        continue;
      }
    }
    groups.push([chunk]);
  }

  const out = [`--- ${options.oldLabel}`, `+++ ${options.newLabel}`];
  for (const group of groups) {
    const first = group[0];
    const last = group[group.length - 1];
    if (first === undefined || last === undefined) continue;

    const start1 = Math.max(0, first.buffer1[0] - context);
    const start2 = first.buffer2[0] - (first.buffer1[0] - start1);
    const end1 = Math.min(a.length, last.buffer1[0] + last.buffer1[1] + context);

    const body: string[] = [];
    let position = start1;
    let length1 = 0;
    let length2 = 0;
    for (const chunk of group) {
      for (; position < chunk.buffer1[0]; position++) {
        body.push(emit(' ', a[position] ?? ''));
        length1++;
        length2++;
      }
      for (const line of chunk.buffer1Content) {
        body.push(emit('-', line));
        length1++;
      }
      for (const line of chunk.buffer2Content) {
        body.push(emit('+', line));
        length2++;
      }
      position = chunk.buffer1[0] + chunk.buffer1[1];
    }
    for (; position < end1; position++) {
      body.push(emit(' ', a[position] ?? ''));
      length1++;
      length2++;
    }
    out.push(`@@ -${range(start1, length1)} +${range(start2, length2)} @@`, ...body);
  }
  return `${out.join('\n')}\n`;
}
