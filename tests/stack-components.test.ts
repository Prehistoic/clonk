import { parse as parseYaml } from 'yaml';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';
import { STACKS } from '../src/core/detect.js';
import { renderStackComponent } from '../src/core/stack-gen.js';
import { loadToolchain } from '../src/core/toolchain.js';
import { applyInstall, planInstall } from '../src/core/install.js';

const templates = join(import.meta.dirname, '..', 'templates', 'components');
const wrapper = join(templates, 'hook', 'run-tool', 'files', '.claude', 'hooks', 'run-tool.sh');

describe('generated stack components', () => {
  it.each(STACKS)('%s matches its toolchain.yaml (run `npm run stacks` if not)', async (stack) => {
    for (const [path, content] of renderStackComponent(await loadToolchain(stack))) {
      expect(readFileSync(join(templates, 'stack', stack, path), 'utf8'), path).toBe(content);
    }
  });

  it.each(STACKS)(
    '%s lists every tool in the table, CLAUDE.md and the permissions',
    async (stack) => {
      const catalog = await loadCatalog();
      const component = catalog.get(`stack/${stack}`);
      expect(component).toBeDefined();
      const table = component?.files.find((f) => f.path.endsWith('.tsv'))?.content ?? '';
      const allow = (
        component?.merge['.claude/settings.json'] as { permissions: { allow: string[] } }
      ).permissions.allow;
      for (const tool of (await loadToolchain(stack)).tools) {
        const run = tool.run.join(' ');
        expect(table, tool.id).toContain(`\t${run}\t`);
        expect(component?.claudeMd, tool.id).toContain(`\`${run}\``);
        expect(allow, tool.id).toContain(`Bash(${run})`);
      }
    },
  );

  it('the wrapper is executable and installs together with its permission rule', async () => {
    expect(statSync(wrapper).mode & 0o111).not.toBe(0);
    const catalog = await loadCatalog();
    const hook = catalog.get('hook/run-tool');
    expect(hook?.files.find((f) => f.path.endsWith('run-tool.sh'))?.executable).toBe(true);
  });
});

describe('stack config files', () => {
  const EXPECTED: Record<string, string[]> = {
    typescript: ['eslint.config.js', '.prettierrc.json', '.prettierignore', 'tsconfig.json'],
    python: ['ruff.toml', 'mypy.ini'],
    go: ['.golangci.yml'],
    rust: ['rustfmt.toml', 'clippy.toml', 'rust-toolchain.toml'],
  };

  it.each(STACKS)('%s ships its starting configuration with the component', async (stack) => {
    const component = (await loadCatalog()).get(`stack/${stack}`);
    const paths = component?.files.map((f) => f.path) ?? [];
    for (const file of EXPECTED[stack] ?? []) expect(paths, file).toContain(file);
    expect(component?.description).toContain('starting configuration');
  });

  it('the JSON and YAML configs are valid', async () => {
    const catalog = await loadCatalog();
    const file = (stack: string, path: string) =>
      catalog.get(`stack/${stack}`)?.files.find((f) => f.path === path)?.content ?? '';
    for (const path of ['.prettierrc.json', 'tsconfig.json']) {
      expect(() => JSON.parse(file('typescript', path)) as unknown, path).not.toThrow();
    }
    expect(parseYaml(file('go', '.golangci.yml'))).toHaveProperty('linters.enable');
  });

  it('the TypeScript eslint config only imports packages the toolchain installs', async () => {
    const toolchain = await loadToolchain('typescript');
    const installs = toolchain.tools.map((t) => t.install).join(' ');
    const config = toolchain.configs.find((c) => c.path === 'eslint.config.js')?.content ?? '';
    for (const pkg of ['@eslint/js', 'eslint-plugin-security', 'typescript-eslint']) {
      expect(config).toContain(`'${pkg}'`);
      expect(installs).toContain(pkg);
    }
  });
});

describe('run-tool.sh', () => {
  let dir: string;
  let bin: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-wrap-'));
    bin = join(dir, 'bin');
    mkdirSync(bin);
    mkdirSync(join(dir, '.claude', 'toolchain'), { recursive: true });
    mkdirSync(join(dir, '.clonk'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const fakeTool = (name: string, exitCode: number, say = '') => {
    const file = join(bin, name);
    writeFileSync(
      file,
      `#!/bin/sh\ncase "$1" in --version | --x) exit 0 ;; esac\necho "${say}"\nexit ${exitCode}\n`,
    );
    chmodSync(file, 0o755);
  };
  const configure = () =>
    writeFileSync(join(dir, '.clonk', 'config.json'), JSON.stringify({ stack: 'demo' }, null, 2));
  const table = (...rows: string[]) =>
    writeFileSync(join(dir, '.claude', 'toolchain', 'demo.tsv'), `# header\n${rows.join('\n')}\n`);
  const run = (role: string, env: Record<string, string> = {}) =>
    spawnSync('bash', [wrapper, role], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: `${bin}:/usr/bin:/bin`, CLAUDE_PROJECT_DIR: dir, ...env },
    });

  it('passes when the tool finds nothing', () => {
    configure();
    fakeTool('lintr', 0, 'clean');
    table('lint\tlintr\t1\tlintr --version\tlintr .\tget lintr');
    const result = run('lint');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('clean');
  });

  it("passes the tool's own exit code through when it finds problems", () => {
    configure();
    fakeTool('scan', 7);
    table('sast\tscan\t1\tscan --version\tscan .\tget scan');
    expect(run('sast').status).toBe(7);
  });

  it('searches the same extra directories as the CLI (toolPath in src/core/toolchain.ts)', () => {
    const script = readFileSync(wrapper, 'utf8');
    for (const part of ['.venv/bin', 'GOBIN', 'GOPATH', '.cargo/bin', '.local/bin']) {
      expect(script, part).toContain(part);
    }
  });

  it('finds a tool in the project virtualenv even when it is not on the PATH', () => {
    configure();
    mkdirSync(join(dir, '.venv', 'bin'), { recursive: true });
    const file = join(dir, '.venv', 'bin', 'venvtool');
    writeFileSync(file, '#!/bin/sh\necho from-venv\n');
    chmodSync(file, 0o755);
    table('lint\tvenvtool\t1\tvenvtool --version\tvenvtool .\tget venvtool');
    const result = run('lint');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('from-venv');
  });

  it('finds a tool in the virtualenv Poetry reports, outside the project', () => {
    writeFileSync(
      join(dir, '.clonk', 'config.json'),
      JSON.stringify({ stack: 'demo', packageManager: 'poetry' }),
    );
    const venv = join(dir, 'elsewhere', 'bin');
    mkdirSync(venv, { recursive: true });
    const tool = join(venv, 'poetrytool');
    writeFileSync(tool, '#!/bin/sh\necho from-poetry-env\n', { mode: 0o755 });
    writeFileSync(join(bin, 'poetry'), `#!/bin/sh\necho ${join(dir, 'elsewhere')}\n`, {
      mode: 0o755,
    });
    table('lint\tpoetrytool\t1\tpoetrytool --version\tpoetrytool .\tget poetrytool');
    const result = run('lint');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('from-poetry-env');
  });

  it('skips a missing lint tool with one warning', () => {
    configure();
    table('lint\tnope-lint\t1\tnope-lint --version\tnope-lint .\tget nope-lint');
    const result = run('lint');
    expect(result.status).toBe(0);
    expect(result.stderr).toContain(
      'nope-lint (lint) is not installed; skipping. Install: get nope-lint',
    );
  });

  it('warns loudly about a missing security tool without blocking', () => {
    configure();
    table('secrets\tnope-scan\t1\tnope-scan --version\tnope-scan .\tget nope-scan');
    const result = run('secrets');
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('SECURITY TOOL MISSING');
  });

  it('ignores a legacy CLONK_PROFILE and a profile in the config', () => {
    writeFileSync(
      join(dir, '.clonk', 'config.json'),
      JSON.stringify({ stack: 'demo', profile: 'strict' }, null, 2),
    );
    table('secrets\tnope-scan\t1\tnope-scan --version\tnope-scan .\tget nope-scan');
    expect(run('secrets', { CLONK_PROFILE: 'strict' }).status).toBe(0);
  });

  it('reports findings even when another tool of the same role is missing', () => {
    configure();
    fakeTool('scan', 3);
    table(
      'sast\tgone\t1\tgone --version\tgone .\tget gone',
      'sast\tscan\t1\tscan --version\tscan .\tget scan',
    );
    expect(run('sast').status).toBe(3);
  });

  it('does not let a tool consume the tool table through stdin', () => {
    configure();
    const reader = join(bin, 'reader');
    writeFileSync(reader, '#!/bin/sh\ncat >/dev/null\nexit 0\n');
    chmodSync(reader, 0o755);
    fakeTool('second', 5);
    table(
      'test\treader\t1\treader --x\treader\tget reader',
      'test\tsecond\t1\tsecond --x\tsecond\tget second',
    );
    expect(run('test').status).toBe(5);
  });

  it('rejects an unknown role and does nothing without a stack', () => {
    expect(run('bogus').status).toBe(2);
    expect(run('lint').status).toBe(0);
    expect(run('lint').stderr).toContain('no stack is configured');
  });

  it('is clean under shellcheck when it is available', () => {
    const result = spawnSync('shellcheck', [wrapper], { encoding: 'utf8' });
    if (result.error !== undefined) return; // shellcheck is not installed; CI runs it
    expect(result.status, result.stdout).toBe(0);
  });

  it('installs executable through the install engine', async () => {
    const catalog = await loadCatalog();
    const components = ['hook/run-tool', 'stack/python'].flatMap((id) => catalog.get(id) ?? []);
    await applyInstall(dir, await planInstall(dir, components), {
      clonkVersion: '0.5.0',
      config: {
        schemaVersion: 1,
        preset: 'default',
        scm: 'none',
        stack: 'python',
        gitFlow: 'main',
      },
    });
    expect(statSync(join(dir, '.claude/hooks/run-tool.sh')).mode & 0o111).not.toBe(0);
    execFileSync('bash', ['-n', join(dir, '.claude/hooks/run-tool.sh')]);
  });
});

describe('stack rules', () => {
  it.each(STACKS)('%s ships a short language rule that repeats no tool command', async (stack) => {
    const file = readFileSync(
      join(templates, 'stack', stack, 'files', '.claude', 'rules', `${stack}.md`),
      'utf8',
    );
    expect(file.trimEnd().split('\n').length).toBeLessThanOrEqual(12);
    expect(file).not.toMatch(/run-tool/);
    expect(file).not.toMatch(/^---/);
    for (const tool of (await loadToolchain(stack)).tools) {
      expect(file, tool.id).not.toContain(`\`${tool.run.join(' ')}\``);
    }
  });

  it('installing the python stack writes the rule', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clonk-rule-'));
    try {
      const catalog = await loadCatalog();
      const components = ['hook/run-tool', 'stack/python'].flatMap((id) => catalog.get(id) ?? []);
      await applyInstall(dir, await planInstall(dir, components), {
        clonkVersion: '0.5.0',
        config: {
          schemaVersion: 1,
          preset: 'default',
          scm: 'none',
          stack: 'python',
          gitFlow: 'main',
        },
      });
      expect(readFileSync(join(dir, '.claude/rules/python.md'), 'utf8')).toContain('# Python');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
