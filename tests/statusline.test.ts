import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const components = join(import.meta.dirname, '..', 'templates', 'components');
const userCopy = join(components, 'user', 'statusline', 'files', 'statusline.sh');
const hookCopy = join(components, 'hook', 'statusline', 'files', '.claude', 'statusline.sh');

const hasJq = spawnSync('jq', ['--version']).status === 0;
// eslint-disable-next-line no-control-regex
const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-statusline-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (stdin: string) =>
  spawnSync('bash', [hookCopy], {
    input: stdin,
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin' },
  });

const session = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    model: { id: 'claude-opus-4-5', display_name: 'Opus' },
    workspace: { current_dir: dir },
    cost: { total_cost_usd: 0.01234, total_lines_added: 12, total_lines_removed: 3 },
    context_window: { used_percentage: 8.4 },
    ...extra,
  });

describe('statusline.sh copies', () => {
  it('the user and project copies are identical', () => {
    expect(readFileSync(userCopy, 'utf8')).toBe(readFileSync(hookCopy, 'utf8'));
  });
});

describe.skipIf(!hasJq)('statusline.sh', () => {
  it('shows repo, branch, model, context, cost, lines and rate limits', () => {
    spawnSync('git', ['init', '-q', '-b', 'topic'], { cwd: dir });
    const result = run(
      session({
        rate_limits: { five_hour: { used_percentage: 77 }, seven_day: { used_percentage: 20 } },
      }),
    );
    expect(result.status).toBe(0);
    const line = strip(result.stdout.trim());
    expect(line).toContain('(topic)');
    expect(line).toContain('Opus 4.5');
    expect(line).toContain('8%');
    expect(line).toContain('$0.01');
    expect(line).toContain('+12/-3');
    expect(line).toContain('5h');
    expect(line).toContain('77%');
    expect(line).toContain('wk');
    expect(line).toContain('20%');
    expect(result.stdout.trim().split('\n')).toHaveLength(1);
  });

  it('separates the model from a labelled context bar', () => {
    const line = strip(run(session()).stdout);
    expect(line).toMatch(/Opus 4\.5 \| ctx [█░]{10} 8%/);
  });

  it('draws bars of whole cells with no gap, at any percentage', () => {
    for (const pct of [0, 3, 37, 50, 92, 100]) {
      const line = strip(run(session({ context_window: { used_percentage: pct } })).stdout);
      expect(line).toMatch(/ctx (█*)(░*) /);
      const bar = /ctx ([█░]+) /.exec(line)?.[1] ?? '';
      expect(bar).toHaveLength(10);
      expect(bar).toMatch(/^█*░*$/);
    }
  });

  it('omits rate limits when there are none', () => {
    const line = strip(run(session()).stdout);
    expect(line).toContain('Opus 4.5');
    expect(line).not.toContain('5h');
    expect(line).not.toContain('wk');
  });

  it('works outside a git repository', () => {
    const result = run(session());
    expect(result.status).toBe(0);
    expect(strip(result.stdout)).not.toContain('(');
    expect(strip(result.stdout)).toContain('Opus');
  });

  it('exits 0 on empty or garbage input', () => {
    for (const input of ['', 'garbage', '{}']) {
      expect(run(input).status).toBe(0);
    }
  });
});
