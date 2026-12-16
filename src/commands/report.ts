import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clonkDir } from '../core/paths.js';
import { type CommandIO, defaultIO } from './io.js';

interface EventLine {
  ts: string;
  event: string;
  detail: string;
}

function parse(text: string): { events: EventLine[]; skipped: number } {
  const events: EventLine[] = [];
  let skipped = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    try {
      const v = JSON.parse(line) as Partial<EventLine>;
      if (typeof v.ts === 'string' && typeof v.event === 'string') {
        events.push({
          ts: v.ts,
          event: v.event,
          detail: typeof v.detail === 'string' ? v.detail : '',
        });
      } else skipped++;
    } catch {
      skipped++;
    }
  }
  return { events, skipped };
}

function tally(values: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/** `clonk report`: summarises the local observability log. Read-only. */
export async function runReport(options: { projectRoot: string; io?: CommandIO }): Promise<number> {
  const io = options.io ?? defaultIO;
  let text: string;
  try {
    text = await readFile(
      join(clonkDir(options.projectRoot), 'observability', 'events.jsonl'),
      'utf8',
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    io.out('No events recorded yet. Install `hook/observe` to start logging tool use.');
    return 0;
  }
  const { events, skipped } = parse(text);
  const tools = tally(events.filter((e) => e.event === 'tool').map((e) => e.detail));
  const blocks = tally(events.filter((e) => e.event === 'guard-blocked').map((e) => e.detail));
  const stamps = events.map((e) => e.ts).sort();
  const row = ([name, count]: [string, number]) => `  ${String(count).padStart(6)}  ${name}`;
  const lines = [
    `${String(events.length)} events from ${stamps[0] ?? '-'} to ${stamps[stamps.length - 1] ?? '-'}`,
    '',
    'Tool calls:',
    ...(tools.length === 0 ? ['  none'] : tools.map(row)),
    '',
    'Blocked by the secret-file guard:',
    ...(blocks.length === 0 ? ['  none'] : blocks.map(row)),
  ];
  if (skipped > 0) lines.push('', `${String(skipped)} unreadable line(s) were ignored.`);
  io.out(lines.join('\n'));
  return 0;
}
