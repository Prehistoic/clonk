import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..', '..');
const CLI = join(ROOT, 'dist', 'cli.js');
const DRIVER = join(ROOT, 'tests', 'e2e', 'drive.py');

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
// eslint-disable-next-line no-control-regex
const COLOUR = /\u001b\[[0-9;]*m/;

let project: string;

beforeAll(() => {
  if (!existsSync(CLI)) throw new Error('dist/cli.js is missing: run `npm run build` first');
});

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'clonk-e2e-'));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

function drive(keys: string[], options: { columns?: number; env?: Record<string, string> } = {}) {
  const result = spawnSync(
    'python3',
    [DRIVER, CLI, project, String(options.columns ?? 80), ...keys],
    {
      encoding: 'utf8',
      env: { ...process.env, CLONK_NO_UPDATE_CHECK: '1', ...options.env },
    },
  );
  if (result.status !== 0) throw new Error(`driver failed: ${result.stderr}`);
  const parsed = JSON.parse(result.stdout) as { raw: string; exit: number };
  return { raw: parsed.raw, text: parsed.raw.replace(ANSI, ''), exit: parsed.exit };
}

const ENTERS = ['enter', 'enter', 'enter', 'enter', 'enter', 'enter']; // preset, git flow, host, stack, collaboration files, confirm

describe('clonk init in a real terminal', () => {
  it('sets up the project when every default is accepted', () => {
    const { text, exit } = drive(ENTERS);
    expect(exit).toBe(0);
    expect(text).toContain('30 to create');
    expect(text).toContain('clonk is set up.');
    expect(readFileSync(join(project, 'CLAUDE.md'), 'utf8')).toContain('Working agreements');
    expect(existsSync(join(project, '.clonk', 'manifest.json'))).toBe(true);
  });

  it('writes nothing and exits 130 on Ctrl+C at the host question', () => {
    const { text, exit } = drive(['enter', 'enter', 'ctrl-c']);
    expect(exit).toBe(130);
    expect(text).toContain('Cancelled. Nothing was written.');
    expect(readdirSync(project)).toEqual([]);
  });

  it('writes nothing when the review is declined', () => {
    const { text, exit } = drive([...ENTERS.slice(0, 5), 'down', 'enter']);
    expect(exit).toBe(130);
    expect(text).toContain('Write these changes?');
    expect(readdirSync(project)).toEqual([]);
  });

  it('shows no colour codes when NO_COLOR is set', () => {
    const { raw, exit } = drive(ENTERS, { env: { NO_COLOR: '1' } });
    expect(exit).toBe(0);
    expect(raw).not.toMatch(COLOUR);
  });

  it('keeps the review screen inside a 60-column terminal', () => {
    const { text, exit } = drive(ENTERS, { columns: 60 });
    expect(exit).toBe(0);
    const review = text.split('\n').filter((line) => /^│\s+create\s/.test(line));
    expect(review.length).toBe(30);
    for (const line of review) expect(line.length).toBeLessThanOrEqual(60);
  });

  it('refuses to run without a terminal, instead of hanging', () => {
    const result = spawnSync('node', [CLI, 'init'], {
      encoding: 'utf8',
      cwd: project,
      input: '',
      env: { ...process.env, CLONK_NO_UPDATE_CHECK: '1' },
      timeout: 10_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('needs a terminal');
    expect(readdirSync(project)).toEqual([]);
  });
});
