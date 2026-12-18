import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInit } from '../src/commands/init.js';
import type { Catalog, Kind } from '../src/core/catalog.js';
import { loadCatalog } from '../src/core/catalog.js';
import { loadProjectConfig } from '../src/core/config.js';
import { loadManifest } from '../src/core/manifest.js';
import type { DownloadDeps } from '../src/core/download.js';
import type { Exec } from '../src/core/toolchain.js';
import { acceptInitial, CANCEL, FakePrompter } from './helpers/fake-prompter.js';

const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'clonk-init-'));
});

afterEach(() => {
  try {
    chmodSync(join(root, '.claude', 'commands'), 0o755);
  } catch {
    // only exists in the failure test
  }
  rmSync(root, { recursive: true, force: true });
});

const read = (path: string) => readFileSync(join(root, path), 'utf8');
const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const gitRepo = (remote: string) => {
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git', 'config'), `[remote "origin"]\n\turl = ${remote}\n`);
  writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
};
/** Every tool is installed, so init has nothing to offer to install. */
const everythingInstalled: Exec = () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
const run = (
  prompter: FakePrompter,
  exec: Exec = everythingInstalled,
  download: DownloadDeps = {
    fetch: () => Promise.reject(new Error('offline')),
    binDir: join(root, 'fake-bin'),
  },
) =>
  runInit({
    projectRoot: root,
    prompter,
    clonkVersion: '0.3.0',
    width: 100,
    exec,
    download,
  });

const SKIP = 'skip';
/** The preset and the default git flow: minimal and default ask no component questions. */
const happy = (preset = 'default') => [preset, acceptInitial];

describe('runInit', () => {
  it('sets up a project end to end with the default preset', async () => {
    gitRepo('git@github.com:acme/app.git');
    writeFileSync(join(root, 'pyproject.toml'), '');
    const prompter = new FakePrompter([...happy(), acceptInitial, true]);

    const code = await run(prompter);
    expect(code).toBe(0);
    expect(prompter.remaining).toBe(0);
    expect(read('CLAUDE.md')).toContain('Working agreements');
    expect(read('CLAUDE.md')).toContain('Python toolchain');
    expect(existsSync(join(root, '.claude/toolchain/python.tsv'))).toBe(true);
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(true);
    expect(existsSync(join(root, '.claude/commands/review.md'))).toBe(true);
    expect(existsSync(join(root, '.claude/rules/commit-messages.md'))).toBe(true);

    const config = await loadProjectConfig(root);
    expect(config).toMatchObject({
      status: 'ok',
      config: { preset: 'default', scm: 'github', stack: 'python' },
    });
    expect((await loadManifest(root)).status).toBe('ok');
    expect(prompter.shown('intro')).toEqual(['clonk 0.3.0']);
    expect(prompter.shown('outro')).toEqual(['clonk is set up.']);
  });

  it('asks where the project is hosted only when it cannot tell', async () => {
    const detected = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    gitRepo('https://gitlab.com/acme/app.git');
    await run(detected);
    expect(detected.asked.some((q) => q.includes('hosted'))).toBe(false);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { scm: 'gitlab' } });

    rmSync(join(root, '.clonk'), { recursive: true });
    rmSync(join(root, '.git'), { recursive: true });
    const asked = new FakePrompter([...happy(), 'gitlab', SKIP, acceptInitial, true]);
    expect(await run(asked)).toBe(0);
    expect(asked.asked.some((q) => q.includes('hosted'))).toBe(true);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { scm: 'gitlab' } });
  });

  it('offers GitHub first and by default, Skip last, and stores Skip as none', async () => {
    let options: { choices: { value: string; label: string }[]; initial: string } | undefined;
    const prompter = new FakePrompter([
      ...happy(),
      (o: NonNullable<typeof options>) => {
        options = o;
        return 'none';
      },
      SKIP,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(options?.choices.map((c) => c.label)).toEqual(['GitHub', 'GitLab', 'Skip']);
    expect(options?.initial).toBe('github');
    expect(await loadProjectConfig(root)).toMatchObject({ config: { scm: 'none' } });
  });

  it('warns when the directory is not a git repository', async () => {
    const prompter = new FakePrompter([...happy(), 'none', SKIP, true]);
    await run(prompter);
    expect(prompter.shown('warn').join('\n')).toContain('not a git repository');
  });

  it('uses a detected stack silently, even when several are found', async () => {
    gitRepo('git@github.com:acme/app.git');
    writeFileSync(join(root, 'pyproject.toml'), '');
    writeFileSync(join(root, 'go.mod'), '');
    const prompter = new FakePrompter([...happy(), acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.some((q) => q.includes('stack'))).toBe(false);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { stack: 'python' } });
  });

  it('asks for the stack when none is detected, offering Skip last', async () => {
    gitRepo('git@github.com:acme/app.git');
    let options: { choices: { value: string }[] } | undefined;
    const prompter = new FakePrompter([
      ...happy(),
      (o: NonNullable<typeof options>) => {
        options = o;
        return 'go';
      },
      acceptInitial,
      true,
      // Go tools are installed here but not in go.mod, so init offers to record them.
      false,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(options?.choices.at(-1)?.value).toBe(SKIP);
    expect(options?.choices.map((c) => c.value)).toContain('go');
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(true);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { stack: 'go' } });
  });

  it('drops the toolchain and the run-tool hook, and unsets the stack, on Skip', async () => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(existsSync(join(root, '.claude/toolchain'))).toBe(false);
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(false);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { stack: null } });
  });

  it('offers the collaboration files of the host pre-ticked, and installs only those kept', async () => {
    gitRepo('git@github.com:acme/app.git');
    let offered: string[] = [];
    const prompter = new FakePrompter([
      ...happy(),
      SKIP,
      (o: { initial: string[] }) => {
        offered = o.initial;
        return ['scm-file/github-pr-template'];
      },
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(offered).toEqual([
      'scm-file/github-codeowners',
      'scm-file/github-issue-templates',
      'scm-file/github-pr-template',
    ]);
    expect(existsSync(join(root, '.github/PULL_REQUEST_TEMPLATE.md'))).toBe(true);
    expect(existsSync(join(root, '.github/ISSUE_TEMPLATE'))).toBe(false);
    expect(existsSync(join(root, '.gitlab'))).toBe(false);
  });

  it('offers GitLab files for a GitLab project and none without a host', async () => {
    gitRepo('https://gitlab.com/acme/app.git');
    const lab = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    expect(await run(lab)).toBe(0);
    expect(existsSync(join(root, '.gitlab/merge_request_templates/Default.md'))).toBe(true);
    expect(existsSync(join(root, '.github'))).toBe(false);

    rmSync(root, { recursive: true, force: true });
    root = mkdtempSync(join(tmpdir(), 'clonk-init-'));
    const none = new FakePrompter([...happy(), 'none', SKIP, true]);
    expect(await run(none)).toBe(0);
    expect(none.asked.some((q) => q.includes('collaboration'))).toBe(false);
  });

  it('does not ask which components to install for minimal or default', async () => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter([...happy('minimal'), acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.filter((q) => q.startsWith('multiselect'))).toEqual([]);
    expect(existsSync(join(root, '.claude/settings.json'))).toBe(true);
    expect(existsSync(join(root, '.claude/rules/commit-messages.md'))).toBe(false);
  });

  it('asks one multiselect per group for custom, starting from the default set', async () => {
    gitRepo('git@github.com:acme/app.git');
    const offered: Record<string, string[]> = {};
    const record = (name: string) => (o: { initial: string[]; choices: { value: string }[] }) => {
      offered[name] = o.initial;
      expect(o.choices.length).toBeGreaterThan(0);
      return o.initial;
    };
    const prompter = new FakePrompter([
      'custom',
      acceptInitial,
      record('extensions'),
      record('automation'),
      record('files'),
      SKIP,
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.filter((q) => q.startsWith('multiselect'))).toEqual([
      'multiselect: Extensions: agents, commands and skills (a = all)',
      'multiselect: Automation: hooks, rules and MCP servers (a = all)',
      'multiselect: Project files: CI workflows and repository files (a = all)',
    ]);
    expect(offered['extensions']).toContain('command/review');
    expect(offered['automation']).toContain('rule/conventional-commits');
    expect(await loadProjectConfig(root)).toMatchObject({ config: { preset: 'custom' } });
  });

  it('installs only what the user selected in custom, and offers custom-only components', async () => {
    gitRepo('git@github.com:acme/app.git');
    let extensions: string[] = [];
    let extensionInitial: string[] = [];
    const prompter = new FakePrompter([
      'custom',
      acceptInitial,
      (o: { choices: { value: string }[]; initial: string[] }) => {
        extensions = o.choices.map((c) => c.value);
        extensionInitial = o.initial;
        return ['command/commit'];
      },
      [],
      [],
      SKIP,
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(extensions).toContain('command/scaffold');
    expect(extensionInitial).not.toContain('command/scaffold');
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(true);
    expect(existsSync(join(root, '.claude/commands/commit.md'))).toBe(true);
    expect(existsSync(join(root, '.claude/commands/review.md'))).toBe(false);
    expect(readdirSync(join(root, '.claude/rules'))).toEqual(['basic-gitflow.md']);
  });

  it('skips a group question that has no members', async () => {
    gitRepo('git@github.com:acme/app.git');
    const catalog = await loadCatalog();
    const trimmed = {
      ...catalog,
      components: catalog.components.filter(
        (c) => c.kind !== 'mcp' && c.kind !== 'hook' && c.kind !== 'rule',
      ),
      byKind: (kind: Kind) =>
        catalog.byKind(kind).filter((c) => !['mcp', 'hook', 'rule'].includes(c.kind)),
      get: (id: string) => catalog.get(id),
    } as Catalog;
    const prompter = new FakePrompter([
      'custom',
      acceptInitial,
      acceptInitial,
      acceptInitial,
      SKIP,
      acceptInitial,
      true,
    ]);
    await runInit({
      projectRoot: root,
      prompter,
      clonkVersion: '0.3.0',
      width: 100,
      catalog: trimmed,
    });
    expect(prompter.asked.filter((q) => q.startsWith('multiselect'))).toHaveLength(2);
  });
});

describe('cancelling', () => {
  it.each([
    ['at the preset', [CANCEL]],
    ['at the git flow question', ['default', CANCEL]],
    ['at a custom component list', ['custom', 'main', CANCEL]],
    ['at the stack question', ['default', 'main', 'none', CANCEL]],
    ['at the review screen', ['default', 'main', 'none', SKIP, CANCEL]],
    ['by declining the review', ['default', 'main', 'none', SKIP, false]],
  ])('%s writes nothing and exits 130', async (_name, answers) => {
    const prompter = new FakePrompter(answers);
    expect(await run(prompter)).toBe(130);
    expect(prompter.shown('cancelled')).toEqual(['Cancelled. Nothing was written.']);
    expect(existsSync(join(root, '.clonk'))).toBe(false);
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false);
    expect(existsSync(join(root, '.claude'))).toBe(false);
  });
});

describe('git flow', () => {
  const rules = () => readdirSync(join(root, '.claude/rules')).sort();

  it('asks right after the preset, offering feature to main first and by default', async () => {
    gitRepo('git@github.com:acme/app.git');
    let options: { choices: { value: string }[]; initial: string } | undefined;
    const prompter = new FakePrompter([
      'default',
      (o: NonNullable<typeof options>) => {
        options = o;
        return 'main';
      },
      SKIP,
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.slice(0, 2)).toEqual([
      'select: Which preset?',
      'select: Which git flow does this project follow?',
    ]);
    expect(options?.choices.map((c) => c.value)).toEqual(['main', 'release']);
    expect(options?.initial).toBe('main');
  });

  it.each([
    ['default', 'main', 'basic-gitflow.md', 'gitflow.md'],
    ['default', 'release', 'gitflow.md', 'basic-gitflow.md'],
  ])('%s with the %s flow installs only %s', async (preset, flow, installed, other) => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter([preset, flow, SKIP, acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(await loadProjectConfig(root)).toMatchObject({ config: { gitFlow: flow } });
    expect(rules()).toContain(installed);
    expect(rules()).not.toContain(other);
  });

  it('installs the matching rule in custom and does not offer either flow rule', async () => {
    gitRepo('git@github.com:acme/app.git');
    const offered: string[] = [];
    const record = (o: { choices: { value: string }[]; initial: string[] }) => {
      offered.push(...o.choices.map((c) => c.value));
      return o.initial;
    };
    const prompter = new FakePrompter([
      'custom',
      'release',
      record,
      record,
      record,
      SKIP,
      false,
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(offered).not.toContain('ci/github-branch-policy');
    expect(offered).toContain('rule/conventional-commits');
    expect(offered).not.toContain('rule/gitflow');
    expect(offered).not.toContain('rule/basic-gitflow');
    expect(rules()).toContain('gitflow.md');
    expect(rules()).not.toContain('basic-gitflow.md');
  });

  it.each([
    ['main', 'repo-file/renovate', 'repo-file/renovate-release'],
    ['release', 'repo-file/renovate-release', 'repo-file/renovate'],
  ])('custom with the %s flow offers only %s', async (flow, offeredId, hiddenId) => {
    gitRepo('git@github.com:acme/app.git');
    const offered: string[] = [];
    const record = (o: { choices: { value: string }[]; initial: string[] }) => {
      offered.push(...o.choices.map((c) => c.value));
      return o.initial;
    };
    const prompter = new FakePrompter([
      'custom',
      flow,
      record,
      record,
      (o: { choices: { value: string }[]; initial: string[] }) => {
        offered.push(...o.choices.map((c) => c.value));
        return [...o.initial, offeredId];
      },
      SKIP,
      ...(flow === 'release' ? [false] : []),
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(offered).toContain(offeredId);
    expect(offered).not.toContain(hiddenId);
    expect(existsSync(join(root, 'renovate.json'))).toBe(true);
  });

  it.each(['minimal', 'default'])('does not install Renovate in the %s preset', async (preset) => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter([
      preset,
      'release',
      ...(preset === 'minimal' ? [] : [SKIP]),
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(existsSync(join(root, 'renovate.json'))).toBe(false);
  });

  it.each([
    ['release', 'github', true],
    ['main', 'github', false],
    ['release', 'gitlab', false],
  ])('offers the branch policy for %s on %s: %s', async (flow, host, offered) => {
    gitRepo(`git@${host}.com:acme/app.git`);
    const prompter = new FakePrompter([
      'custom',
      flow,
      acceptInitial,
      acceptInitial,
      acceptInitial,
      SKIP,
      ...(offered ? [true] : []),
      acceptInitial,
      true,
    ]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.some((q) => q.includes('ci/github-branch-policy'))).toBe(offered);
    expect(existsSync(join(root, '.github/workflows/branch-policy.yml'))).toBe(offered);
  });

  it('does not offer the branch policy for the default preset', async () => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter(['default', 'release', SKIP, acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.asked.some((q) => q.includes('branch-policy'))).toBe(false);
  });

  it('records the flow for minimal but installs no flow rule', async () => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter(['minimal', 'release', acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(await loadProjectConfig(root)).toMatchObject({
      config: { preset: 'minimal', gitFlow: 'release' },
    });
    expect(existsSync(join(root, '.claude/rules'))).toBe(false);
  });
});

describe('existing files', () => {
  it('refuses to run in a project that already has clonk state, without asking anything', async () => {
    write('.clonk/manifest.json', '{}');
    const prompter = new FakePrompter([]);
    expect(await run(prompter)).toBe(1);
    expect(prompter.shown('error').join('\n')).toContain('already has clonk state');
  });

  it('keeps a differing file when the user chooses to keep it', async () => {
    gitRepo('git@github.com:acme/app.git');
    write('.claude/commands/review.md', 'mine');
    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, 'keep', true]);
    expect(await run(prompter)).toBe(0);
    expect(read('.claude/commands/review.md')).toBe('mine');
    expect(prompter.shown('warn').join('\n')).toContain('.claude/commands/review.md');
  });

  it('replaces it, with a backup, when the user chooses to', async () => {
    gitRepo('git@github.com:acme/app.git');
    write('.claude/commands/review.md', 'mine');
    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, 'overwrite', true]);
    expect(await run(prompter)).toBe(0);
    expect(read('.claude/commands/review.md')).toContain('Review the changes');
    expect(prompter.shown('note').join('\n')).toContain('.clonk/backups/');
  });

  it('leaves an unparseable settings.json alone and says so, without offering to overwrite it', async () => {
    gitRepo('git@github.com:acme/app.git');
    write('.claude/settings.json', '{ broken');
    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    expect(await run(prompter)).toBe(0);
    expect(read('.claude/settings.json')).toBe('{ broken');
    expect(prompter.shown('warn').join('\n')).toContain('settings.json');
    expect(prompter.asked.some((q) => q.includes('already exists'))).toBe(false);
  });

  it('preserves the user’s own CLAUDE.md text', async () => {
    gitRepo('git@github.com:acme/app.git');
    write('CLAUDE.md', '# Mine\n\nKeep this.\n');
    await run(new FakePrompter([...happy(), SKIP, acceptInitial, true]));
    expect(read('CLAUDE.md').startsWith('# Mine\n\nKeep this.\n')).toBe(true);
    expect(read('CLAUDE.md')).toContain('Working agreements');
  });
});

describe('review screen', () => {
  it('is shown before anything is written, with a summary title', async () => {
    gitRepo('git@github.com:acme/app.git');
    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    await run(prompter);
    const review = prompter.shown('note').find((n) => n.includes('to create'));
    expect(review).toBeDefined();
    expect(review).toContain('CLAUDE.md');
    expect(review).toContain('.claude/settings.json');
  });
});

describe('failure', () => {
  it.skipIf(isRoot)('reports the error and leaves the project untouched', async () => {
    gitRepo('git@github.com:acme/app.git');
    write('CLAUDE.md', '# Mine\n');
    mkdirSync(join(root, '.claude', 'commands'), { recursive: true });
    chmodSync(join(root, '.claude', 'commands'), 0o555);

    const prompter = new FakePrompter([...happy(), SKIP, acceptInitial, true]);
    expect(await run(prompter)).toBe(1);
    expect(prompter.shown('error').join('\n')).toContain('rolled back');
    expect(prompter.shown('spinner-fail')).toEqual(['Nothing was changed']);
    expect(read('CLAUDE.md')).toBe('# Mine\n');
    expect(existsSync(join(root, '.clonk', 'manifest.json'))).toBe(false);
  });

  describe('installing missing tools', () => {
    /** Every tool is missing except uv-installed ones after they ran. */
    const recorder = (installCode = 0) => {
      const ran: string[] = [];
      const exec: Exec = (argv) => {
        const line = argv.join(' ');
        if (['uv', 'python3', 'poetry', '.venv/bin/pip'].includes(argv[0] ?? '')) {
          ran.push(line);
          return Promise.resolve({ code: installCode, output: 'boom\n' });
        }
        return Promise.resolve({ code: 127, output: '' });
      };
      return { ran, exec };
    };
    const answers = (install: boolean) => [...happy(), acceptInitial, true, install];

    it('installs the missing tools once each when the user accepts', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const { ran, exec } = recorder();
      const prompter = new FakePrompter(answers(true));
      expect(await run(prompter, exec)).toBe(0);
      expect(ran).toContain('uv add --dev ruff');
      expect(ran.filter((l) => l === 'uv add --dev ruff')).toHaveLength(1);
      expect(prompter.asked.some((q) => q.includes('Install the missing tools'))).toBe(true);
    });

    describe('for a Python project whose stack is chosen by hand', () => {
      const choose = (manager: string | ((o: { choices: { value: string }[] }) => string)) => [
        ...happy(),
        'python',
        manager,
        acceptInitial,
        true,
        true,
      ];

      it('offers uv, pip and poetry, uv first, and creates pyproject.toml for uv', async () => {
        gitRepo('git@github.com:acme/app.git');
        const { ran, exec } = recorder();
        let offered: string[] = [];
        const prompter = new FakePrompter(
          choose((o) => {
            offered = o.choices.map((c) => c.value);
            return 'uv';
          }),
        );
        expect(await run(prompter, exec)).toBe(0);
        expect(offered).toEqual(['uv', 'pip', 'poetry']);
        expect(ran.slice(0, 2)).toEqual(['uv init --bare', 'uv add --dev ruff']);
        expect(await loadProjectConfig(root)).toMatchObject({ config: { packageManager: 'uv' } });
      });

      it('uses pip and requirements-dev.txt when pip is chosen', async () => {
        gitRepo('git@github.com:acme/app.git');
        const { ran, exec } = recorder();
        expect(await run(new FakePrompter(choose('pip')), exec)).toBe(0);
        expect(ran).toEqual([
          'python3 -m venv .venv',
          '.venv/bin/pip install -r requirements-dev.txt',
        ]);
        expect(read('requirements-dev.txt')).toContain('ruff>=0.6.0');
        expect(existsSync(join(root, 'pyproject.toml'))).toBe(false);
        expect(await loadProjectConfig(root)).toMatchObject({ config: { packageManager: 'pip' } });
      });

      it('uses poetry add --group dev when poetry is chosen', async () => {
        gitRepo('git@github.com:acme/app.git');
        const { ran, exec } = recorder();
        expect(await run(new FakePrompter(choose('poetry')), exec)).toBe(0);
        expect(ran.slice(0, 2)).toEqual([
          'poetry init --no-interaction',
          'poetry add --group dev ruff',
        ]);
        expect(ran.some((l) => l.startsWith('uv'))).toBe(false);
        expect(await loadProjectConfig(root)).toMatchObject({
          config: { packageManager: 'poetry' },
        });
      });
    });

    it('asks nothing about the package manager when the stack is detected, and records the detected one', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[tool.poetry]\nname = "x"\n');
      writeFileSync(join(root, 'poetry.lock'), '');
      const { ran, exec } = recorder();
      const prompter = new FakePrompter(answers(true));
      expect(await run(prompter, exec)).toBe(0);
      expect(prompter.asked.some((q) => q.includes('built'))).toBe(false);
      expect(ran).toContain('poetry add --group dev ruff');
      expect(await loadProjectConfig(root)).toMatchObject({ config: { packageManager: 'poetry' } });
    });

    it('records no package manager for a stack that has only one', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'go.mod'), 'module x\n');
      const prompter = new FakePrompter([...happy(), acceptInitial, true, false]);
      expect(await run(prompter)).toBe(0);
      const loaded = await loadProjectConfig(root);
      expect(loaded.status === 'ok' && 'packageManager' in loaded.config).toBe(false);
    });

    it('creates a virtualenv and uses pip when the project only has requirements files', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'requirements.txt'), 'flask\n');
      const { ran, exec } = recorder();
      expect(await run(new FakePrompter(answers(true)), exec)).toBe(0);
      expect(ran[0]).toBe('python3 -m venv .venv');
      expect(ran).toContain('.venv/bin/pip install -r requirements-dev.txt');
      expect(ran.some((l) => l.startsWith('uv add'))).toBe(false);
      const declared = read('requirements-dev.txt');
      expect(declared).toContain('ruff>=0.6.0');
      expect(declared).toContain('pytest>=8.0.0');
    });

    it('lists every tool in requirements-dev.txt at write time, even installed ones, and declining installs nothing', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'requirements.txt'), 'flask\n');
      const prompter = new FakePrompter([...happy(), acceptInitial, true]);
      expect(await run(prompter)).toBe(0);
      expect(read('requirements-dev.txt')).toContain('ruff>=0.6.0');
      expect(read('requirements-dev.txt')).toContain('pip-audit>=2.7.0');
      expect(prompter.asked.some((q) => q.includes('Install the missing tools'))).toBe(false);
    });

    it('shows the dependency file in the review and writes it with the files', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'requirements.txt'), 'flask\n');
      const { ran, exec } = recorder();
      const prompter = new FakePrompter(answers(false));
      await run(prompter, exec);
      expect(read('requirements-dev.txt')).toContain('mypy>=1.10.0');
      expect(ran).toEqual([]);
      const review = prompter.events.find((e) => e.kind === 'note' && e.text.includes('to create'));
      // eslint-disable-next-line no-control-regex
      expect(review?.text.replace(/\u001b\[[0-9;]*m/g, '')).toMatch(
        /create\s+requirements-dev\.txt/,
      );
      // No separate log lines about the manifest.
      expect(
        prompter.events.some((e) => e.kind === 'info' && e.text.includes('requirements-dev')),
      ).toBe(false);
    });

    describe('shows the manifest in the review for every stack', () => {
      const review = (prompter: FakePrompter) =>
        (prompter.events.find((e) => e.kind === 'note' && e.text.includes('to create'))?.text ?? '')
          // eslint-disable-next-line no-control-regex
          .replace(/\u001b\[[0-9;]*m/g, '');

      it.each([
        ['typescript', {}, /create\s+package\.json\s+manifest with required tools/],
        [
          'typescript',
          { 'package.json': '{}' },
          /merge\s+package\.json\s+manifest with required tools \(on install\)/,
        ],
        [
          'python',
          { 'pyproject.toml': '[project]\nname = "x"\n' },
          /merge\s+pyproject\.toml\s+manifest with required tools/,
        ],
        ['python', { 'requirements.txt': 'x\n' }, /create\s+requirements-dev\.txt\s+manifest/],
        ['go', { 'go.mod': 'module x\n' }, /merge\s+go\.mod\s+manifest with required tools/],
        ['rust', { 'Cargo.toml': '[package]\n' }, /create\s+rust-toolchain\.toml/],
      ] as const)('%s with %j', async (stack, files, expected) => {
        gitRepo('git@github.com:acme/app.git');
        const marker: Record<string, string> = {
          typescript: 'tsconfig.json',
          python: 'requirements.txt',
          go: 'go.mod',
          rust: 'Cargo.toml',
        };
        write(marker[stack] ?? '', '{}\n');
        for (const [path, content] of Object.entries(files)) write(path, content);
        const prompter = new FakePrompter([...happy(), acceptInitial, true, false, false]);
        await run(prompter);
        expect(review(prompter)).toMatch(expected);
        // The manifest is listed once, whoever writes it.
        const rows = review(prompter)
          .split('\n')
          .filter((l) =>
            /\s(package\.json|pyproject\.toml|go\.mod|rust-toolchain\.toml|requirements-dev\.txt)\s/.test(
              l,
            ),
          );
        expect(rows).toHaveLength(1);
      });
    });

    it('offers to record an installed tool that the project does not list yet', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const ran: string[] = [];
      const exec: Exec = (argv) => {
        if (argv[0] === 'uv') ran.push(argv.join(' '));
        return Promise.resolve({ code: 0, output: 'x 99.0.0' });
      };
      const prompter = new FakePrompter(answers(true));
      expect(await run(prompter, exec)).toBe(0);
      expect(ran).toContain('uv add --dev ruff');
    });

    it('does not log a line once a tool is installed', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const { exec } = recorder();
      const prompter = new FakePrompter(answers(true));
      await run(prompter, exec);
      const logs = prompter.events.filter((e) => e.kind === 'info').map((e) => e.text);
      expect(logs.some((t) => t.startsWith('Installing ruff'))).toBe(true);
      expect(logs.some((t) => t.startsWith('Installed'))).toBe(false);
    });

    it('downloads betterleaks, discarding a download that fails its checksum', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const { exec } = recorder();
      const urls: string[] = [];
      const fetcher: typeof fetch = (url) => {
        urls.push(String(url));
        return Promise.resolve(new Response('not the real archive'));
      };
      const binDir = join(root, 'fake-bin');
      const prompter = new FakePrompter(answers(true));
      const download: DownloadDeps = { fetch: fetcher, binDir, arch: 'x64' };
      expect(await run(prompter, exec, download)).toBe(0);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('betterleaks_2.0.3_linux_x64.tar.gz');
      expect(existsSync(join(binDir, 'betterleaks'))).toBe(false);
      expect(
        prompter.events.some((e) => e.kind === 'warn' && e.text.includes('checksum mismatch')),
      ).toBe(true);
    });

    it('installs nothing when the user declines', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const { ran, exec } = recorder();
      const fetcher: typeof fetch = () => Promise.reject(new Error('must not download'));
      const download: DownloadDeps = { fetch: fetcher, binDir: join(root, 'fake-bin') };
      expect(await run(new FakePrompter(answers(false)), exec, download)).toBe(0);
      expect(ran).toEqual([]);
    });

    it('keeps the setup when an install fails', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "x"\n');
      const { exec } = recorder(1);
      const prompter = new FakePrompter(answers(true));
      expect(await run(prompter, exec)).toBe(0);
      expect(existsSync(join(root, '.clonk', 'config.json'))).toBe(true);
      expect(prompter.events.some((e) => e.kind === 'warn' && e.text.includes('failed'))).toBe(
        true,
      );
    });

    it('asks nothing when every tool is installed and listed', async () => {
      gitRepo('git@github.com:acme/app.git');
      writeFileSync(join(root, 'requirements.txt'), 'flask\n');
      const prompter = new FakePrompter([...happy(), acceptInitial, true]);
      expect(await run(prompter)).toBe(0);
      expect(prompter.asked.some((q) => q.includes('Install the missing tools'))).toBe(false);
    });
  });
});
