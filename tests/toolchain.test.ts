import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STACKS } from '../src/core/detect.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { loadCatalog } from '../src/core/catalog.js';
import {
  type Exec,
  ROLES,
  ToolchainError,
  checkTool,
  compareVersions,
  extractVersion,
  loadToolchain,
} from '../src/core/toolchain.js';
import { runDoctor } from '../src/commands/doctor.js';
import { runTools } from '../src/commands/tools.js';

describe('bundled toolchains', () => {
  it.each(STACKS)(
    '%s loads and covers lint, format, test, dependency audit and secrets',
    async (stack) => {
      const { tools } = await loadToolchain(stack);
      const roles = new Set(tools.map((t) => t.role));
      for (const role of ['lint', 'format', 'test', 'deps-audit', 'secrets'] as const) {
        expect(roles, `${stack} needs a ${role} tool`).toContain(role);
      }
      for (const tool of tools) expect(ROLES).toContain(tool.role);
      expect(new Set(tools.map((t) => t.id)).size).toBe(tools.length);
    },
  );

  it('every stack except rust has a static security scanner', async () => {
    for (const stack of ['python', 'typescript', 'go'] as const) {
      expect((await loadToolchain(stack)).tools.some((t) => t.role === 'sast')).toBe(true);
    }
  });

  it('shares the secrets scanner across stacks', async () => {
    for (const stack of STACKS) {
      expect((await loadToolchain(stack)).tools.map((t) => t.id)).toContain('betterleaks');
    }
  });
});

describe('loadToolchain validation', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-tc-'));
    mkdirSync(join(dir, 'common'));
    mkdirSync(join(dir, 'x'));
    writeFileSync(join(dir, 'common', 'toolchain.yaml'), 'tools: []\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports every problem at once', async () => {
    writeFileSync(
      join(dir, 'x', 'toolchain.yaml'),
      'tools:\n  - id: a\n    role: nope\n    run: bad\n    minVersion: 1\n',
    );
    const error = await loadToolchain('x', dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolchainError);
    const text = (error as Error).message;
    expect(text).toContain("'role' must be one of");
    expect(text).toContain("'run' must be a non-empty list");
    expect(text).toContain("'check' must be a non-empty list");
    expect(text).toContain("'minVersion'");
    expect(text).toContain("'summary' is required");
  });

  it('rejects duplicate ids', async () => {
    const tool =
      '  - {id: a, role: lint, summary: s, why: w, run: [a], check: [a], required: true, install: i}\n';
    writeFileSync(join(dir, 'x', 'toolchain.yaml'), `tools:\n${tool}${tool}`);
    await expect(loadToolchain('x', dir)).rejects.toThrow(/duplicate tool id 'a'/);
  });
});

describe('versions', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('0.5.9', '0.6.0')).toBe(-1);
  });
  it('finds the first version in tool output', () => {
    expect(extractVersion('ruff 0.6.4\n')).toBe('0.6.4');
    expect(extractVersion('go version go1.22.3 linux/amd64')).toBe('1.22.3');
    expect(extractVersion('no digits')).toBeNull();
  });
});

describe('checkTool', () => {
  const tool = {
    id: 't',
    role: 'lint' as const,
    summary: '',
    why: '',
    run: ['t'],
    check: ['t', '--version'],
    minVersion: '1.5.0',
    required: true,
    install: 'get t',
  };
  const exec =
    (code: number, output: string): Exec =>
    () =>
      Promise.resolve({ code, output });

  it('classifies missing, outdated and ok tools', async () => {
    expect(await checkTool(tool, '.', exec(127, ''))).toEqual({ state: 'missing' });
    expect(await checkTool(tool, '.', exec(0, 't 1.4.9'))).toEqual({
      state: 'outdated',
      version: '1.4.9',
      minVersion: '1.5.0',
    });
    expect(await checkTool(tool, '.', exec(0, 't 1.5.0'))).toEqual({
      state: 'ok',
      version: '1.5.0',
    });
  });

  it('trusts a tool whose output has no version', async () => {
    expect(await checkTool(tool, '.', exec(0, 'fine'))).toEqual({ state: 'ok', version: null });
  });

  it('actually runs a real command', async () => {
    const real = { ...tool, check: ['node', '--version'], minVersion: '1.0.0' };
    expect((await checkTool(real, '.')).state).toBe('ok');
    expect(await checkTool({ ...real, check: ['definitely-not-installed-xyz'] }, '.')).toEqual({
      state: 'missing',
    });
  });
});

describe('runTools and doctor', () => {
  let root: string;
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (t: string) => out.push(t), err: (t: string) => err.push(t) };
  const onlyInstalled =
    (...names: string[]): Exec =>
    (argv) =>
      Promise.resolve(
        names.includes(argv[0] ?? '')
          ? { code: 0, output: `${argv[0]} 99.0.0` }
          : { code: 127, output: '' },
      );

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'clonk-tools-'));
    out.length = 0;
    err.length = 0;
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('lists tools and the install commands for missing ones', async () => {
    const code = await runTools({
      projectRoot: root,
      stack: 'python',
      exec: onlyInstalled('ruff'),
      io,
    });
    expect(code).toBe(1);
    const text = out.join('\n');
    expect(text).toContain('ok       lint       ruff');
    expect(text).toContain('MISSING  sast       bandit');
    expect(text).toContain('uv add --dev bandit');
  });

  it('succeeds when everything required is present', async () => {
    const all = (): Exec => () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
    expect(await runTools({ projectRoot: root, stack: 'go', exec: all(), io })).toBe(0);
  });

  it('rejects unknown stacks and detects none in an empty directory', async () => {
    expect(await runTools({ projectRoot: root, stack: 'cobol', io })).toBe(1);
    expect(await runTools({ projectRoot: root, io })).toBe(1);
    expect(err.join()).toContain('no stack found');
  });

  async function installWith(profile: 'standard' | 'strict') {
    const catalog = await loadCatalog();
    const components = catalog.components.filter((c) => c.presets.includes('default'));
    await applyInstall(root, await planInstall(root, components), {
      clonkVersion: '0.5.0',
      config: { schemaVersion: 1, preset: 'default', scm: 'github', stack: 'python', profile },
    });
    return catalog;
  }

  it('doctor warns about missing tools with the install command', async () => {
    const catalog = await installWith('standard');
    expect(await runDoctor(root, { catalog, io, exec: onlyInstalled('ruff') })).toBe(0);
    expect(out.join('\n')).toMatch(
      /warn\s+bandit \(sast\) is not installed\. Install: uv add --dev bandit/,
    );
  });

  it('doctor fails in strict profile when a security tool is missing, not for a missing linter', async () => {
    const catalog = await installWith('strict');
    const everythingButBandit: Exec = (argv) =>
      Promise.resolve(
        argv[0] === 'bandit' ? { code: 127, output: '' } : { code: 0, output: 'x 99.0.0' },
      );
    expect(await runDoctor(root, { catalog, io, exec: everythingButBandit })).toBe(1);
    out.length = 0;
    const noRuff: Exec = (argv) =>
      Promise.resolve(
        argv[0] === 'ruff' ? { code: 127, output: '' } : { code: 0, output: 'x 99.0.0' },
      );
    expect(await runDoctor(root, { catalog, io, exec: noRuff })).toBe(0);
  });
});
