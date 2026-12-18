import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STACKS } from '../src/core/detect.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { addLines } from '../src/core/manifests.js';
import { fileDeclarations, findMissing, managerFor, resolveTools } from '../src/core/tool-plan.js';
import { loadCatalog } from '../src/core/catalog.js';
import {
  type Exec,
  ROLES,
  ToolchainError,
  checkTool,
  compareVersions,
  extractVersion,
  loadToolchain,
  toolPath,
} from '../src/core/toolchain.js';
import { runDoctor } from '../src/commands/doctor.js';
import { createFormatter } from '../src/ui/format.js';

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

describe('installers', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-inst-'));
    mkdirSync(join(dir, 'common'));
    mkdirSync(join(dir, 'x'));
    writeFileSync(join(dir, 'common', 'toolchain.yaml'), 'tools: []\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const load = (installers: string) => {
    writeFileSync(
      join(dir, 'x', 'toolchain.yaml'),
      `tools:\n  - {id: a, role: lint, summary: s, why: w, run: [a], check: [a], required: true, install: i, installers: ${installers}}\n`,
    );
    return loadToolchain('x', dir);
  };

  it('reads the command that creates the dependency file', async () => {
    const { tools } = await load(
      '{uv: {run: [uv, add, a], create: {file: pyproject.toml, run: [uv, init]}}}',
    );
    expect(tools[0]?.installers['uv']?.create).toEqual({
      file: 'pyproject.toml',
      run: ['uv', 'init'],
    });
  });

  it('reads one recipe per package manager', async () => {
    const { tools } = await load(
      '{uv: {run: [uv, add, a], declare: {file: pyproject.toml, name: a}}, pip: {before: [uv, venv], run: [uv, pip], declare: {file: requirements-dev.txt, line: "a>=1"}}}',
    );
    expect(tools[0]?.installers['uv']).toMatchObject({
      run: ['uv', 'add', 'a'],
      declare: { file: 'pyproject.toml', name: 'a', line: null },
    });
    expect(tools[0]?.installers['pip']).toMatchObject({
      before: ['uv', 'venv'],
      declare: { file: 'requirements-dev.txt', name: 'a', line: 'a>=1' },
    });
  });

  it.each([
    ['{default: {}}', "needs exactly one of 'run' and 'download'"],
    ['{default: {run: [a], download: {binary: a, assets: {}}}}', "needs exactly one of 'run'"],
    ['{default: {run: [a], declare: {file: Cargo.toml, name: a}}}', 'needs a'],
    ['{default: {run: [a], declare: {file: go.mod}}}', "needs a 'name'"],
    ['{default: {run: [a], declare: {file: go.mod, name: a, line: a}}}', "no 'name'"],
    ['{default: {run: [a], after: []}}', "'after' must be a non-empty list"],
    ['{}', "'installers' must map"],
    ['{uv: {run: [a], create: {file: pyproject.toml}}}', "'create' needs a 'file'"],
  ])('rejects %s', async (installers, message) => {
    await expect(load(installers)).rejects.toThrow(message);
  });
});

describe('resolving tools for a project', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-resolve-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('picks the recipe from the manager', async () => {
    const python = await loadToolchain('python');
    const own = (plans: Awaited<ReturnType<typeof resolveTools>>) =>
      plans.filter((p) => p.tool.id !== 'betterleaks');
    const pip = own(await resolveTools(python, dir, 'pip'));
    expect(pip.every((p) => p.manager === 'pip' && p.recipe?.declare?.line)).toBe(true);
    const uv = own(await resolveTools(python, dir, 'uv'));
    expect(uv.every((p) => p.manager === 'uv' && p.recipe?.run?.[0] === 'uv')).toBe(true);
    const poetry = own(await resolveTools(python, dir, 'poetry'));
    expect(poetry.every((p) => p.manager === 'poetry' && p.recipe?.run?.[0] === 'poetry')).toBe(
      true,
    );
    expect(await managerFor('go', dir, 'poetry')).toBe('default');
  });

  describe('the Python package manager', () => {
    const put = (file: string, text = '') => writeFileSync(join(dir, file), text);

    it('is uv for a project that shows nothing else', async () => {
      expect(await managerFor('python', dir)).toBe('uv');
      put('pyproject.toml', '[project]\nname = "x"\n');
      expect(await managerFor('python', dir)).toBe('uv');
    });

    it('is detected from the lock files and tables, uv.lock first', async () => {
      put('requirements.txt', 'flask\n');
      expect(await managerFor('python', dir)).toBe('pip');
      put('pyproject.toml', '[tool.poetry]\nname = "x"\n');
      expect(await managerFor('python', dir)).toBe('poetry');
      rmSync(join(dir, 'pyproject.toml'));
      put('poetry.lock');
      expect(await managerFor('python', dir)).toBe('poetry');
      put('uv.lock');
      expect(await managerFor('python', dir)).toBe('uv');
    });

    it('is the one in the config, whatever the project shows', async () => {
      put('uv.lock');
      expect(await managerFor('python', dir, 'poetry')).toBe('poetry');
      expect(await managerFor('python', dir, 'pip')).toBe('pip');
      expect(await managerFor('python', dir, 'npm')).toBe('uv');
    });

    it('is pip for a pyproject.toml that cannot take uv add', async () => {
      put('pyproject.toml', '[tool.ruff]\nline-length = 100\n');
      expect(await managerFor('python', dir)).toBe('pip');
      expect(await managerFor('python', dir, 'uv')).toBe('pip');
      expect(await managerFor('python', dir, 'poetry')).toBe('poetry');
    });
  });

  it('plans the commands of each Python manager, creating pyproject.toml when it is missing', async () => {
    const python = await loadToolchain('python');
    const absent = () => Promise.resolve({ code: 127, output: '' });
    const plan = async (manager: string) =>
      (await findMissing(await resolveTools(python, dir, manager), dir, absent)).commands
        .map((c) => c.command.join(' '))
        .filter((line) => !line.startsWith('go'));
    expect((await plan('uv')).slice(0, 2)).toEqual(['uv init --bare', 'uv add --dev ruff']);
    expect((await plan('poetry')).slice(0, 2)).toEqual([
      'poetry init --no-interaction',
      'poetry add --group dev ruff',
    ]);
    expect(await plan('pip')).toEqual([
      'python3 -m venv .venv',
      '.venv/bin/pip install -r requirements-dev.txt',
    ]);
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    expect((await plan('uv'))[0]).toBe('uv add --dev ruff');
  });

  it('reads Poetry groups to tell which tools are declared', async () => {
    writeFileSync(
      join(dir, 'pyproject.toml'),
      '[tool.poetry.group.dev.dependencies]\nruff = "*"\npytest = "*"\n',
    );
    const plans = await resolveTools(await loadToolchain('python'), dir);
    expect(plans.every((p) => p.manager === 'poetry')).toBe(true);
    expect(plans.filter((p) => p.declared).map((p) => p.tool.id)).toEqual([
      'ruff',
      'ruff-format',
      'pytest',
      'betterleaks',
    ]);
  });

  it('does not take ruff-lsp for ruff, in either kind of Python project', async () => {
    const python = await loadToolchain('python');
    const declared = async () =>
      (await resolveTools(python, dir)).find((p) => p.tool.id === 'ruff')?.declared;
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\ndependencies = ["ruff-lsp"]\n');
    expect(await declared()).toBe(false);
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\ndependencies = ["Ruff>=0.6"]\n');
    expect(await declared()).toBe(true);
    rmSync(join(dir, 'pyproject.toml'));
    writeFileSync(join(dir, 'requirements-dev.txt'), 'ruff-lsp\n');
    expect(await declared()).toBe(false);
    writeFileSync(join(dir, 'requirements-dev.txt'), 'RUFF==0.9\n');
    expect(await declared()).toBe(true);
  });

  it('knows a tool without a declaration is declared, and one without a recipe is manual', async () => {
    const go = await resolveTools(await loadToolchain('go'), dir);
    const gofmt = go.find((p) => p.tool.id === 'gofmt');
    expect(gofmt).toMatchObject({ recipe: null, declared: true });
    expect(go.find((p) => p.tool.id === 'gosec')?.declared).toBe(false);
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
    installers: {},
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

describe('doctor toolchain', () => {
  let root: string;
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (t: string) => out.push(t), err: (t: string) => err.push(t) };
  const plain = createFormatter({ color: false, width: 120, unicode: false });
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

  it('lists the toolchain with a warning and an install hint for missing tools', async () => {
    const catalog = await installWith();
    const code = await runDoctor(root, {
      catalog,
      stack: 'python',
      exec: onlyInstalled('ruff'),
      formatter: plain,
      io,
    });
    expect(code).toBe(1);
    const text = out.join('\n');
    expect(text).toContain('Toolchain (python)');
    expect(text).toMatch(/\[ok\]\s+lint\s+ruff\s+99\.0\.0/);
    expect(text).toMatch(/\[fail\]\s+sast\s+bandit\s+not installed/);
    expect(text).toMatch(/\+ bandit -+\+\n\s+\| uv add --dev bandit\s+\|/);
  });

  it('puts the toolchain in the JSON report', async () => {
    await runDoctor(root, { stack: 'python', exec: onlyInstalled('ruff'), json: true, io });
    const report = JSON.parse(out.join('\n')) as {
      toolchain: {
        stack: string;
        tools: { id: string; state: string; level: string; fix: string | null }[];
      };
    };
    expect(report.toolchain.stack).toBe('python');
    const bandit = report.toolchain.tools.find((t) => t.id === 'bandit');
    expect(bandit).toMatchObject({ state: 'missing', level: 'fail' });
    expect(bandit?.fix).toContain('bandit');
    expect(report.toolchain.tools.find((t) => t.id === 'ruff')).toMatchObject({ state: 'ok' });
  });

  it.each([
    ['poetry', 'poetry add --group dev bandit'],
    ['pip', 'python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt'],
    ['uv', 'uv add --dev bandit'],
  ])('hints the install command of the %s package manager', async (packageManager, fix) => {
    mkdirSync(join(root, '.clonk'));
    writeFileSync(
      join(root, '.clonk', 'config.json'),
      JSON.stringify({
        schemaVersion: 1,
        preset: 'default',
        scm: 'none',
        stack: 'python',
        gitFlow: 'main',
        packageManager,
      }),
    );
    await runDoctor(root, { stack: 'python', exec: onlyInstalled('ruff'), json: true, io });
    const report = JSON.parse(out.join('\n')) as {
      toolchain: { tools: { id: string; fix: string | null }[] };
    };
    expect(report.toolchain.tools.find((t) => t.id === 'bandit')?.fix).toBe(fix);
  });

  it('rejects unknown stacks and shows no toolchain when none is detected', async () => {
    expect(await runDoctor(root, { stack: 'cobol', io })).toBe(1);
    expect(err.join()).toContain("unknown stack 'cobol'");
    out.length = 0;
    await runDoctor(root, { io });
    expect(out.join('\n')).not.toContain('Toolchain');
  });

  async function installWith() {
    const catalog = await loadCatalog();
    const components = catalog.components.filter((c) => c.presets.includes('default'));
    await applyInstall(root, await planInstall(root, components), {
      clonkVersion: '0.5.0',
      config: {
        schemaVersion: 1,
        preset: 'default',
        scm: 'github',
        stack: 'python',
        gitFlow: 'main',
      },
    });
    return catalog;
  }

  it('doctor fails on a missing required tool and shows the install command', async () => {
    const catalog = await installWith();
    expect(
      await runDoctor(root, { catalog, io, formatter: plain, exec: onlyInstalled('ruff') }),
    ).toBe(1);
    expect(out.join('\n')).toContain('uv add --dev bandit');
  });

  it('doctor fails when a required tool is missing and warns when an optional one is', async () => {
    const catalog = await installWith();
    const without =
      (tool: string): Exec =>
      (argv) =>
        Promise.resolve(
          argv[0] === tool ? { code: 127, output: '' } : { code: 0, output: 'x 99.0.0' },
        );
    expect(await runDoctor(root, { catalog, io, exec: without('bandit') })).toBe(1);
    expect(await runDoctor(root, { catalog, io, exec: without('ruff') })).toBe(1);
    out.length = 0;
    // mypy is optional for Python: it warns but does not fail.
    expect(await runDoctor(root, { catalog, io, exec: without('mypy'), formatter: plain })).toBe(0);
    expect(out.join('\n')).toMatch(/\[warn\]\s+typecheck\s+mypy\s+not installed \(optional\)/);
  });
});

describe('toolPath', () => {
  it('puts the virtualenv, Go and Cargo bin directories that exist before the PATH', () => {
    const home = mkdtempSync(join(tmpdir(), 'clonk-path-'));
    const project = mkdtempSync(join(tmpdir(), 'clonk-path-proj-'));
    try {
      mkdirSync(join(project, '.venv', 'bin'), { recursive: true });
      mkdirSync(join(home, 'go', 'bin'), { recursive: true });
      const path = toolPath(project, { HOME: home, PATH: '/usr/bin' }).split(delimiter);
      expect(path).toEqual([join(project, '.venv', 'bin'), join(home, 'go', 'bin'), '/usr/bin']);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe('toolPath for a Poetry project', () => {
  let dir: string;
  let env: NodeJS.ProcessEnv;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-poetry-'));
    mkdirSync(join(dir, 'fake'));
    mkdirSync(join(dir, 'venv', 'bin'), { recursive: true });
    mkdirSync(join(dir, 'proj', '.clonk'), { recursive: true });
    writeFileSync(join(dir, 'fake', 'poetry'), `#!/bin/sh\necho ${join(dir, 'venv')}\n`, {
      mode: 0o755,
    });
    env = { HOME: dir, PATH: `${join(dir, 'fake')}:/usr/bin:/bin` };
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const configure = (packageManager: string) =>
    writeFileSync(join(dir, 'proj', '.clonk', 'config.json'), JSON.stringify({ packageManager }));

  it('puts the virtualenv that Poetry reports on the PATH when the config says poetry', () => {
    configure('poetry');
    const path = toolPath(join(dir, 'proj'), env).split(delimiter);
    expect(path[0]).toBe(join(dir, 'venv', 'bin'));
  });

  it('does not ask Poetry for any other package manager', () => {
    configure('uv');
    expect(toolPath(join(dir, 'proj'), env).split(delimiter)).not.toContain(
      join(dir, 'venv', 'bin'),
    );
  });

  it('prefers a .venv in the project, without asking Poetry', () => {
    configure('poetry');
    mkdirSync(join(dir, 'proj', '.venv', 'bin'), { recursive: true });
    const path = toolPath(join(dir, 'proj'), env).split(delimiter);
    expect(path[0]).toBe(join(dir, 'proj', '.venv', 'bin'));
    expect(path).not.toContain(join(dir, 'venv', 'bin'));
  });
});

describe('declaring tools for the whole team', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-declare-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('creates the content with a header and adds only the packages that are missing', () => {
    const created = addLines(null, ['ruff>=0.6.0', 'pytest>=8.0.0']) ?? '';
    expect(created.startsWith('# Development tools, declared by clonk.')).toBe(true);
    const text = addLines(created.replace('ruff>=0.6.0', 'Ruff==0.9.0'), [
      'ruff>=0.6.0',
      'mypy>=1.10.0',
    ]);
    expect(text).toContain('Ruff==0.9.0');
    expect(text).not.toContain('ruff>=0.6.0');
    expect(text).toContain('mypy>=1.10.0');
    expect(text?.match(/pytest/g)).toHaveLength(1);
    expect(addLines('ruff\n', ['ruff>=0.6.0'])).toBeNull();
  });

  it('keeps an existing file without a trailing newline intact', () => {
    expect(addLines('black', ['ruff>=0.6.0'])).toBe('black\nruff>=0.6.0\n');
  });

  it('plans requirements-dev.txt as part of the install: backed up, merged, never tracked', async () => {
    const tc = await loadToolchain('python');
    writeFileSync(join(dir, 'requirements-dev.txt'), 'black\n');
    const plan = await planInstall(dir, [], {
      declarations: fileDeclarations(await resolveTools(tc, dir)),
    });
    const [change] = plan.changes;
    expect(change).toMatchObject({
      path: 'requirements-dev.txt',
      strategy: 'lines',
      action: 'update',
    });
    expect(change?.newContent.startsWith('black\nruff>=0.6.0\n')).toBe(true);
    const result = await applyInstall(dir, plan, {
      clonkVersion: '1.0.0',
      config: {
        schemaVersion: 1,
        preset: 'default',
        scm: 'none',
        stack: 'python',
        gitFlow: 'main',
      },
    });
    expect(result.written).toEqual(['requirements-dev.txt']);
    expect(readFileSync(join(dir, 'requirements-dev.txt'), 'utf8')).toBe(change?.newContent);
    expect(readFileSync(join(dir, '.clonk', 'manifest.json'), 'utf8')).not.toContain(
      'requirements',
    );
    // Once every line is there, nothing is planned.
    expect(
      (await planInstall(dir, [], { declarations: fileDeclarations(await resolveTools(tc, dir)) }))
        .changes,
    ).toEqual([]);
  });

  it('plans go get -tool for each Go tool and one go install tool at the end', async () => {
    const { commands } = await findMissing(
      await resolveTools(await loadToolchain('go'), dir),
      dir,
      () => Promise.resolve({ code: 127, output: '' }),
    );
    const lines = commands.map((c) => c.command.join(' '));
    expect(lines.filter((l) => l.startsWith('go get -tool'))).toHaveLength(3);
    expect(lines.filter((l) => l === 'go install tool')).toHaveLength(1);
    expect(lines.at(-1)).toBe('go install tool');
  });

  it('lists every Python tool in requirements-dev.txt outside uv projects, installed or not', async () => {
    const python = await loadToolchain('python');
    const declared = fileDeclarations(await resolveTools(python, dir, 'pip'));
    const lines = declared.get('requirements-dev.txt') ?? [];
    expect(lines.filter((l) => l === 'ruff>=0.6.0')).toHaveLength(1);
    expect(lines).toContain('pytest>=8.0.0');
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    expect(fileDeclarations(await resolveTools(python, dir, 'uv')).size).toBe(0);
  });

  it('still plans a command for a tool that is installed but not declared', async () => {
    const present = () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    const first = await findMissing(
      await resolveTools(await loadToolchain('python'), dir),
      dir,
      present,
    );
    expect(first.missing).toEqual([]);
    expect(first.commands.map((c) => c.command.join(' '))).toContain('uv add --dev ruff');
    writeFileSync(
      join(dir, 'pyproject.toml'),
      '[project]\nname = "x"\n[dependency-groups]\ndev = ["ruff>=0.6", "mypy", "pytest", "bandit", "pip-audit"]\n',
    );
    expect(
      (await findMissing(await resolveTools(await loadToolchain('python'), dir), dir, present))
        .commands,
    ).toEqual([]);
  });

  it('plans nothing for a declared, installed non-uv Python project, and only the install if missing', async () => {
    const tc = await loadToolchain('python');
    for (const [file, lines] of fileDeclarations(await resolveTools(tc, dir, 'pip')))
      writeFileSync(join(dir, file), addLines(null, lines) ?? '');
    const present = () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
    expect((await findMissing(await resolveTools(tc, dir, 'pip'), dir, present)).commands).toEqual(
      [],
    );
    const absent = () => Promise.resolve({ code: 127, output: '' });
    const lines = (await findMissing(await resolveTools(tc, dir, 'pip'), dir, absent)).commands.map(
      (c) => c.command.join(' '),
    );
    expect(lines).toEqual([
      'python3 -m venv .venv',
      '.venv/bin/pip install -r requirements-dev.txt',
    ]);
  });

  it('knows a Go tool is declared when go.mod has its tool directive', async () => {
    const present = () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
    const tc = await loadToolchain('go');
    expect(
      (await findMissing(await resolveTools(tc, dir), dir, present)).commands.length,
    ).toBeGreaterThan(0);
    writeFileSync(
      join(dir, 'go.mod'),
      'module x\n\ntool (\n\tgithub.com/golangci/golangci-lint/cmd/golangci-lint\n\tgithub.com/securego/gosec/v2/cmd/gosec\n\tgolang.org/x/vuln/cmd/govulncheck\n)\n',
    );
    expect((await findMissing(await resolveTools(tc, dir), dir, present)).commands).toEqual([]);
  });
});
