import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';

const script = join(
  import.meta.dirname,
  '..',
  'templates/components/hook/session-context/files/.claude/hooks/session-context.sh',
);

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-session-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const git = (...args: string[]) => {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
};
const run = () =>
  spawnSync('bash', [script], {
    input: '{"hook_event_name":"SessionStart"}',
    encoding: 'utf8',
    cwd: dir,
    env: { PATH: '/usr/bin:/bin', CLAUDE_PROJECT_DIR: dir },
  });
const initRepo = () => {
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  git('config', 'commit.gpgsign', 'false');
};
const commit = (name: string) => {
  writeFileSync(join(dir, name), name);
  git('add', name);
  git('commit', '-q', '-m', `add ${name}`);
};

describe('session-context.sh', () => {
  it('prints nothing outside a git repository, with or without a clonk config', () => {
    expect(run()).toMatchObject({ status: 0, stdout: '' });
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(join(dir, '.clonk', 'config.json'), '{"preset":"default","stack":"typescript"}');
    expect(run()).toMatchObject({ status: 0, stdout: '' });
  });

  it('reports branch, a clean tree and the last 5 commits', () => {
    initRepo();
    for (let i = 1; i <= 7; i++) commit(`f${i}`);
    const { status, stdout } = run();
    expect(status).toBe(0);
    expect(stdout).toContain('Branch: main');
    expect(stdout).toContain('Uncommitted changes: none');
    expect(stdout).toContain('add f7');
    expect(stdout).toContain('add f3');
    expect(stdout).not.toContain('add f2');
  });

  it('counts uncommitted changes and lists only the first 10', () => {
    initRepo();
    commit('base');
    for (let i = 1; i <= 12; i++) writeFileSync(join(dir, `new${String(i).padStart(2, '0')}`), 'x');
    const { stdout } = run();
    expect(stdout).toContain('Uncommitted changes: 12 file(s)');
    expect(stdout).toContain('new10');
    expect(stdout).not.toContain('new11');
    expect(stdout).toContain('... and 2 more');
  });

  it('works in a repository with no commits yet', () => {
    initRepo();
    const { status, stdout } = run();
    expect(status).toBe(0);
    expect(stdout).toContain('Branch: main');
  });

  it('adds the preset and stack from .clonk/config.json', () => {
    initRepo();
    commit('base');
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(
      join(dir, '.clonk', 'config.json'),
      JSON.stringify({ schemaVersion: 1, preset: 'custom', scm: 'none', stack: 'python' }, null, 2),
    );
    const { stdout } = run();
    expect(stdout).toContain('clonk preset: custom');
    expect(stdout).toContain('clonk stack: python');
  });

  it('omits the clonk lines without a config or with a null stack', () => {
    initRepo();
    commit('base');
    expect(run().stdout).not.toContain('clonk preset');
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(join(dir, '.clonk', 'config.json'), '{"preset":"minimal","stack":null}');
    const { stdout } = run();
    expect(stdout).toContain('clonk preset: minimal');
    expect(stdout).not.toContain('clonk stack');
  });

  it('exits 0 on a corrupt config', () => {
    initRepo();
    commit('base');
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(join(dir, '.clonk', 'config.json'), 'not json');
    expect(run().status).toBe(0);
  });
});

describe('hook/session-context component', () => {
  it('registers a SessionStart hook and merges idempotently next to the other hooks', async () => {
    const catalog = await loadCatalog();
    const components = [
      'hook/session-context',
      'hook/prompt-secret-scan',
      'hook/guard-sensitive',
    ].flatMap((id) => catalog.get(id) ?? []);
    expect(components).toHaveLength(3);
    const options = {
      clonkVersion: '1.1.0',
      config: { schemaVersion: 1, preset: 'custom', scm: 'none', stack: null, gitFlow: 'main' },
    } as const;
    await applyInstall(dir, await planInstall(dir, components), options);
    const path = join(dir, '.claude', 'settings.json');
    const first = readFileSync(path, 'utf8');
    await applyInstall(dir, await planInstall(dir, components), options);
    expect(readFileSync(path, 'utf8')).toBe(first);

    const hooks = (JSON.parse(first) as { hooks: Record<string, unknown[]> }).hooks;
    expect(hooks['SessionStart']).toEqual([
      {
        matcher: 'startup|resume|clear',
        hooks: [
          { type: 'command', command: '$CLAUDE_PROJECT_DIR/.claude/hooks/session-context.sh' },
        ],
      },
    ]);
    expect(hooks['UserPromptSubmit']).toHaveLength(1);
    expect(hooks['PreToolUse']).toHaveLength(1);
  });

  it('is in the default and custom presets', async () => {
    const component = (await loadCatalog()).get('hook/session-context');
    expect(component?.presets).toEqual(['default', 'custom']);
  });

  it('keeps /start from running its own git commands', () => {
    const start = readFileSync(
      join(
        import.meta.dirname,
        '..',
        'templates/components/command/start/files/.claude/commands/start.md',
      ),
      'utf8',
    );
    expect(start).not.toMatch(/Run `git status`/);
    expect(start).toContain('already in your context');
  });
});
