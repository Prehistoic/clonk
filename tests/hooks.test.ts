import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { loadProjectConfig } from '../src/core/config.js';
import { runProfile } from '../src/commands/profile.js';

const hooks = join(import.meta.dirname, '..', 'templates', 'components', 'hook');
const guard = join(hooks, 'guard-sensitive', 'files', '.claude', 'hooks', 'guard-sensitive.sh');
const gate = join(hooks, 'commit-gate', 'files', '.claude', 'hooks', 'commit-gate.sh');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-hook-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const call = (script: string, stdin: string, env: Record<string, string> = {}) =>
  spawnSync('bash', [script], {
    input: stdin,
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', CLAUDE_PROJECT_DIR: dir, ...env },
  });
const bash = (command: string) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
const file = (tool: string, path: string) =>
  JSON.stringify({ tool_name: tool, tool_input: { file_path: path, content: 'x' } });

describe('guard-sensitive.sh', () => {
  it.each([
    bash('cat .env'),
    bash('cat ./.env.production'),
    bash('cp "./config/prod.pem" /tmp'),
    bash('cat ~/.ssh/id_rsa'),
    bash('FOO=1 cat ~/.aws/credentials'),
    bash('echo hi && cat .npmrc'),
    bash('git add .env'),
    file('Read', '/home/me/.ssh/config'),
    file('Edit', '/repo/.env.local'),
    file('Write', '/repo/keys/server.key'),
    file('MultiEdit', '/repo/credentials.json'),
    JSON.stringify({ tool_name: 'NotebookEdit', tool_input: { notebook_path: '/r/.env' } }),
  ])('blocks %s', (input) => {
    const result = call(guard, input);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('blocked');
  });

  it.each([
    bash('cat .env.example'),
    bash('cat .env.sample && echo ok'),
    bash('npm test'),
    bash('git status'),
    bash('grep -rn "environment" src'),
    file('Edit', '/repo/src/app.ts'),
    file('Read', '/repo/README.md'),
    file('Write', '/repo/.env.example'),
    JSON.stringify({ tool_name: 'Glob', tool_input: { pattern: '**/.env' } }),
  ])('allows %s', (input) => {
    expect(call(guard, input).status).toBe(0);
  });

  it('allows a file edit whose text merely mentions .env', () => {
    const input = JSON.stringify({
      tool_name: 'Edit',
      tool_input: { file_path: '/repo/README.md', new_string: 'copy .env.example to .env' },
    });
    expect(call(guard, input).status).toBe(0);
  });

  it.each(['', 'not json', '{}', bash(''), JSON.stringify({ tool_name: 'Bash', tool_input: {} })])(
    'fails closed on malformed input %j',
    (input) => {
      expect(call(guard, input).status).toBe(2);
    },
  );

  it('stays inside its latency budget', () => {
    const start = Date.now();
    for (let i = 0; i < 10; i++) call(guard, bash('npm run build && npm test'));
    expect((Date.now() - start) / 10).toBeLessThan(200);
  });

  it('records a block in the observability log when it exists', () => {
    mkdirSync(join(dir, '.clonk', 'observability'), { recursive: true });
    call(guard, bash('cat .env'));
    const log = readFileSync(join(dir, '.clonk', 'observability', 'events.jsonl'), 'utf8');
    expect(JSON.parse(log.trim()) as unknown).toMatchObject({ event: 'guard-blocked' });
  });
});

describe('commit-gate.sh', () => {
  /** A fake run-tool.sh that records its role and fails for the roles listed in FAIL_ROLES. */
  function installRunner() {
    mkdirSync(join(dir, '.claude', 'hooks'), { recursive: true });
    const runner = join(dir, '.claude', 'hooks', 'run-tool.sh');
    writeFileSync(
      runner,
      `#!/bin/sh\necho "$1" >> "${dir}/ran.txt"\ncase " $FAIL_ROLES " in *" $1 "*) echo "finding in $1" >&2; exit 1 ;; esac\nexit 0\n`,
    );
    chmodSync(runner, 0o755);
  }
  const ran = () =>
    existsSync(join(dir, 'ran.txt'))
      ? readFileSync(join(dir, 'ran.txt'), 'utf8').trim().split('\n')
      : [];

  beforeEach(installRunner);

  it('ignores commands that are not commits', () => {
    for (const c of ['git status', 'npm test', 'git log --grep commit', 'echo commit']) {
      expect(call(gate, bash(c), { CLONK_PROFILE: 'strict' }).status, c).toBe(0);
    }
    expect(ran()).toEqual([]);
  });

  it('ignores non-Bash tools', () => {
    expect(call(gate, file('Write', '/x/y'), { CLONK_PROFILE: 'strict' }).status).toBe(0);
    expect(ran()).toEqual([]);
  });

  it.each([
    ['minimal', []],
    ['standard', ['secrets']],
    ['strict', ['secrets', 'sast', 'deps-audit']],
  ])('runs the %s checks before a commit', (profile, roles) => {
    const result = call(gate, bash('git commit -m "x"'), { CLONK_PROFILE: profile });
    expect(result.status).toBe(0);
    expect(ran()).toEqual(roles);
  });

  it('recognises commit in compound commands and with options', () => {
    for (const c of [
      'git add . && git commit -m x',
      'git -C sub commit -m x',
      'cd a; git commit',
    ]) {
      rmSync(join(dir, 'ran.txt'), { force: true });
      call(gate, bash(c), { CLONK_PROFILE: 'standard' });
      expect(ran(), c).toEqual(['secrets']);
    }
  });

  it('blocks the commit and shows the findings when a check fails', () => {
    const result = call(gate, bash('git commit -m x'), {
      CLONK_PROFILE: 'standard',
      FAIL_ROLES: 'secrets',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('finding in secrets');
    expect(result.stderr).toContain('commit was blocked');
  });

  it('reads the profile from .clonk/config.json', () => {
    mkdirSync(join(dir, '.clonk'));
    writeFileSync(
      join(dir, '.clonk', 'config.json'),
      JSON.stringify({ profile: 'strict' }, null, 2),
    );
    call(gate, bash('git commit -m x'));
    expect(ran()).toEqual(['secrets', 'sast', 'deps-audit']);
  });

  it('is blocking in strict and lenient otherwise when the wrapper is missing', () => {
    rmSync(join(dir, '.claude', 'hooks', 'run-tool.sh'));
    expect(call(gate, bash('git commit -m x'), { CLONK_PROFILE: 'strict' }).status).toBe(2);
    expect(call(gate, bash('git commit -m x'), { CLONK_PROFILE: 'standard' }).status).toBe(0);
  });
});

describe('hook components', () => {
  it('install executable scripts and register them in settings.json', async () => {
    const catalog = await loadCatalog();
    const components = ['hook/guard-sensitive', 'hook/commit-gate', 'core/permissions'].flatMap(
      (id) => catalog.get(id) ?? [],
    );
    expect(components).toHaveLength(3);
    await applyInstall(dir, await planInstall(dir, components), {
      clonkVersion: '0.6.0',
      config: { schemaVersion: 1, preset: 'custom', scm: 'none', stack: null, profile: 'standard' },
    });
    const settings = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')) as {
      hooks: { PreToolUse: { matcher: string; hooks: { command: string }[] }[] };
    };
    const commands = settings.hooks.PreToolUse.flatMap((e) => e.hooks.map((h) => h.command));
    expect(commands).toEqual([
      '$CLAUDE_PROJECT_DIR/.claude/hooks/commit-gate.sh',
      '$CLAUDE_PROJECT_DIR/.claude/hooks/guard-sensitive.sh',
    ]);
    for (const name of ['guard-sensitive.sh', 'commit-gate.sh']) {
      expect(spawnSync('bash', ['-n', join(dir, '.claude', 'hooks', name)]).status).toBe(0);
    }
  });

  it.each([guard, gate])('%s passes shellcheck when available', (script) => {
    const result = spawnSync('shellcheck', [script], { encoding: 'utf8' });
    if (result.error !== undefined) return;
    expect(result.status, result.stdout).toBe(0);
  });
});

describe('clonk profile', () => {
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (t: string) => out.push(t), err: (t: string) => err.push(t) };
  beforeEach(async () => {
    out.length = 0;
    err.length = 0;
    const catalog = await loadCatalog();
    await applyInstall(
      dir,
      await planInstall(
        dir,
        catalog.components.filter((c) => c.presets.includes('minimal')),
      ),
      {
        clonkVersion: '0.6.0',
        config: {
          schemaVersion: 1,
          preset: 'minimal',
          scm: 'none',
          stack: null,
          profile: 'standard',
        },
      },
    );
  });

  it('shows the active profile and the choices', async () => {
    expect(await runProfile({ projectRoot: dir, io })).toBe(0);
    expect(out.join('\n')).toMatch(/\* standard/);
    expect(out.join('\n')).toContain('strict');
  });

  it('changes the profile and nothing else', async () => {
    expect(await runProfile({ projectRoot: dir, action: 'set', name: 'strict', io })).toBe(0);
    expect(await loadProjectConfig(dir)).toMatchObject({
      config: { profile: 'strict', preset: 'minimal', scm: 'none' },
    });
  });

  it('rejects unknown profiles and actions', async () => {
    expect(await runProfile({ projectRoot: dir, action: 'set', name: 'wild', io })).toBe(1);
    expect(await runProfile({ projectRoot: dir, action: 'set', io })).toBe(1);
    expect(await runProfile({ projectRoot: dir, action: 'frob', io })).toBe(1);
  });

  it('fails outside a clonk project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    expect(await runProfile({ projectRoot: empty, io })).toBe(1);
    rmSync(empty, { recursive: true });
  });
});
