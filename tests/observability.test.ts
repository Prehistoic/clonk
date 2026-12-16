import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runReport } from '../src/commands/report.js';

const hooks = join(import.meta.dirname, '..', 'templates', 'components', 'hook');
const statusline = join(hooks, 'statusline', 'files', '.claude', 'statusline.sh');
const observe = join(hooks, 'observe', 'files', '.claude', 'hooks', 'observe.sh');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-obs-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (script: string, stdin: string, env: Record<string, string> = {}) =>
  spawnSync('bash', [script], {
    input: stdin,
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', CLAUDE_PROJECT_DIR: dir, ...env },
  });

describe('statusline.sh', () => {
  const session = () =>
    JSON.stringify({
      model: { id: 'm', display_name: 'Opus' },
      workspace: { current_dir: dir },
      cost: { total_cost_usd: 0.01234 },
      context_window: { used_percentage: 8.4, current_usage: { input_tokens: 1 } },
      rate_limits: { five_hour: { used_percentage: 77 } },
    });

  it('shows model, context, cost and profile, using the context percentage not the rate limit', () => {
    const result = run(statusline, session(), { CLONK_PROFILE: 'strict' });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('Opus · ctx 8% · $0.01 · strict');
  });

  it('reads the profile from the project config', () => {
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(
      join(dir, '.clonk', 'config.json'),
      JSON.stringify({ profile: 'minimal' }, null, 2),
    );
    expect(run(statusline, session()).stdout).toContain('minimal');
  });

  it('shows the git branch when in a repository', () => {
    spawnSync('git', ['init', '-q', '-b', 'topic'], { cwd: dir });
    expect(run(statusline, session()).stdout).toContain('· topic ·');
  });

  it('survives empty or malformed input', () => {
    for (const input of ['', 'garbage', '{}']) {
      const result = run(statusline, input);
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe('Claude');
    }
  });
});

describe('observe.sh', () => {
  it('logs the tool name and nothing else', () => {
    const input = JSON.stringify({
      tool_name: 'Bash',
      tool_input: { command: 'echo super-secret-token' },
    });
    expect(run(observe, input).status).toBe(0);
    const log = readFileSync(join(dir, '.clonk', 'observability', 'events.jsonl'), 'utf8');
    expect(JSON.parse(log.trim()) as unknown).toMatchObject({ event: 'tool', detail: 'Bash' });
    expect(log).not.toContain('secret');
  });

  it('never blocks, even on garbage', () => {
    expect(run(observe, 'garbage').status).toBe(0);
    expect(run(observe, '').status).toBe(0);
  });
});

describe('runReport', () => {
  const out: string[] = [];
  const io = { out: (t: string) => out.push(t), err: () => undefined };
  beforeEach(() => {
    out.length = 0;
  });

  it('says so when nothing was recorded', async () => {
    expect(await runReport({ projectRoot: dir, io })).toBe(0);
    expect(out.join()).toContain('No events recorded yet');
  });

  it('summarises tool calls and blocks, ignoring unreadable lines', async () => {
    mkdirSync(join(dir, '.clonk', 'observability'), { recursive: true });
    const lines = [
      { ts: '2026-01-01T00:00:00Z', event: 'tool', detail: 'Bash' },
      { ts: '2026-01-01T00:00:01Z', event: 'tool', detail: 'Bash' },
      { ts: '2026-01-01T00:00:02Z', event: 'tool', detail: 'Read' },
      { ts: '2026-01-01T00:00:03Z', event: 'guard-blocked', detail: 'Bash' },
    ].map((l) => JSON.stringify(l));
    writeFileSync(
      join(dir, '.clonk', 'observability', 'events.jsonl'),
      `${lines.join('\n')}\nnot json\n`,
    );
    await runReport({ projectRoot: dir, io });
    const text = out.join('\n');
    expect(text).toContain('4 events from 2026-01-01T00:00:00Z to 2026-01-01T00:00:03Z');
    expect(text).toMatch(/2 {2}Bash\n\s+1 {2}Read/);
    expect(text).toMatch(/Blocked by the secret-file guard:\n\s+1 {2}Bash/);
    expect(text).toContain('1 unreadable line(s) were ignored.');
  });
});
