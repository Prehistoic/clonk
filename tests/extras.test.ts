import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalog();
});

const content = (id: string, path: string): string => {
  const file = catalog.get(id)?.files.find((f) => f.path === path);
  if (file === undefined) throw new Error(`${id} has no ${path}`);
  return file.content;
};

describe('CI components', () => {
  const workflows: [string, string][] = [
    ['ci/github-ci', '.github/workflows/ci.yml'],
    ['ci/github-claude-review', '.github/workflows/claude-review.yml'],
    ['ci/gitlab-ci', '.gitlab-ci.yml'],
  ];

  it.each(workflows)('%s is valid YAML', (id, path) => {
    expect(parse(content(id, path))).toBeTypeOf('object');
  });

  it.each(workflows.slice(0, 2))('%s pins every third-party action to a commit SHA', (id, path) => {
    const uses = [...content(id, path).matchAll(/uses: (\S+)/g)].map((m) => m[1] ?? '');
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u, u).toMatch(/@[0-9a-f]{40}$/);
  });

  it('the GitHub CI runs every role through the wrapper', () => {
    const text = content('ci/github-ci', '.github/workflows/ci.yml');
    expect(text).not.toContain('CLONK_PROFILE');
    for (const role of ['lint', 'typecheck', 'test', 'sast', 'deps-audit', 'secrets']) {
      expect(text).toContain(`run: .claude/hooks/run-tool.sh ${role}`);
    }
    expect(text).not.toContain('run-tool.sh format');
    expect(text).toContain('fetch-depth: 0');
    expect(text).toContain('persist-credentials: false');
  });

  it('verifies the betterleaks download against a pinned checksum', () => {
    for (const [id, path] of [workflows[0], workflows[2]] as [string, string][]) {
      const text = content(id, path);
      expect(text, id).toMatch(/[0-9a-f]{64}/);
      expect(text, id).toContain('sha256sum --check');
    }
  });

  it('GitLab CI has a job per language, chosen by marker file', () => {
    const doc = parse(content('ci/gitlab-ci', '.gitlab-ci.yml')) as Record<string, unknown>;
    const jobs = Object.keys(doc).filter((k) => k.startsWith('checks:'));
    expect(jobs.sort()).toEqual(['checks:go', 'checks:node', 'checks:python', 'checks:rust']);
  });

  describe('installs the Python dependencies with the package manager in .clonk/config.json', () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'clonk-ci-'));
      mkdirSync(join(dir, 'bin'));
      mkdirSync(join(dir, '.clonk'));
      for (const name of ['uv', 'pip', 'poetry', 'python']) {
        writeFileSync(join(dir, 'bin', name), `#!/bin/sh\necho "${name} $*" >> "$LOG"\n`);
        chmodSync(join(dir, 'bin', name), 0o755);
      }
      mkdirSync(join(dir, '.venv', 'bin'), { recursive: true });
      writeFileSync(
        join(dir, '.venv', 'bin', 'pip'),
        '#!/bin/sh\necho ".venv/bin/pip $*" >> "$LOG"\n',
        {
          mode: 0o755,
        },
      );
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const sh = (script: string, env: Record<string, string> = {}) => {
      const result = spawnSync('bash', ['-ec', script], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          PATH: `${join(dir, 'bin')}:/usr/bin:/bin`,
          LOG: join(dir, 'log'),
          GITHUB_OUTPUT: join(dir, 'out'),
          GITHUB_PATH: join(dir, 'path'),
          ...env,
        },
      });
      expect(result.status, result.stderr).toBe(0);
    };
    const logged = (): string[] => readFileSync(join(dir, 'log'), 'utf8').trim().split('\n');
    const configure = (manager: string | null) => {
      if (manager === null) return;
      writeFileSync(
        join(dir, '.clonk', 'config.json'),
        JSON.stringify({ packageManager: manager }, null, 2),
      );
    };
    const expected: [string | null, string[]][] = [
      [null, ['uv sync --dev']],
      ['uv', ['uv sync --dev']],
      ['pip', ['python -m venv .venv', '.venv/bin/pip install -r requirements-dev.txt']],
      [
        'poetry',
        ['pip install poetry', 'poetry config virtualenvs.in-project true', 'poetry install'],
      ],
    ];

    it.each(expected)('GitHub CI, for %s', (manager, commands) => {
      const doc = parse(content('ci/github-ci', '.github/workflows/ci.yml')) as {
        jobs: { checks: { steps: { name?: string; run?: string }[] } };
      };
      const step = (name: string) =>
        doc.jobs.checks.steps.find((st) => st.name === name)?.run ?? '';
      configure(manager);
      sh(step('Find the Python package manager'));
      const found = /manager=(\w+)/.exec(readFileSync(join(dir, 'out'), 'utf8'))?.[1] ?? '';
      expect(found).toBe(manager ?? 'uv');
      sh(step('Install Python dependencies'), { MANAGER: found });
      expect(logged()).toEqual(commands);
    });

    it.each(expected)('GitLab CI, for %s', (manager, commands) => {
      const doc = parse(content('ci/gitlab-ci', '.gitlab-ci.yml')) as {
        'checks:python': { before_script: string[] };
      };
      configure(manager);
      sh(doc['checks:python'].before_script[0] ?? '');
      expect(logged().filter((line) => !line.startsWith('pip install uv'))).toEqual(commands);
    });
  });

  it('both CI templates run for pull requests and for main and release branches', () => {
    const github = parse(content('ci/github-ci', '.github/workflows/ci.yml')) as {
      on: { pull_request: unknown; push: { branches: string[] } };
    };
    expect(github.on).toHaveProperty('pull_request');
    expect(github.on.push.branches).toEqual(['main', 'release/**']);

    const gitlab = parse(content('ci/gitlab-ci', '.gitlab-ci.yml')) as {
      workflow: { rules: { if: string }[] };
    };
    const rules = gitlab.workflow.rules.map((r) => r.if);
    expect(rules[0]).toContain('merge_request_event');
    const branch = /=~ \/(.+)\/$/.exec(rules[1] ?? '')?.[1] ?? '';
    const re = new RegExp(branch.replaceAll('\\/', '/'));
    for (const name of ['main', 'release/1.2.0']) expect(re.test(name), name).toBe(true);
    for (const name of ['feature/x', 'release', 'mainline'])
      expect(re.test(name), name).toBe(false);
  });

  it('the Claude review skips forks and treats pull request text as untrusted', () => {
    const text = content('ci/github-claude-review', '.github/workflows/claude-review.yml');
    expect(text).toContain('head.repo.full_name == github.repository');
    expect(text).toContain('untrusted');
    expect(text).toContain('secrets.ANTHROPIC_API_KEY');
  });
});

describe('collaboration files', () => {
  it('GitHub issue forms are valid YAML with the fields GitHub requires', () => {
    for (const name of ['bug', 'feature']) {
      const form = parse(
        content('scm-file/github-issue-templates', `.github/ISSUE_TEMPLATE/${name}.yml`),
      ) as {
        name: string;
        description: string;
        body: unknown[];
      };
      expect(form.name).toBeTruthy();
      expect(form.description).toBeTruthy();
      expect(form.body.length).toBeGreaterThan(0);
    }
  });

  it('puts each host’s files where that host reads them', () => {
    const paths = (id: string) => catalog.get(id)?.files.map((f) => f.path) ?? [];
    expect(paths('scm-file/github-pr-template')).toEqual(['.github/PULL_REQUEST_TEMPLATE.md']);
    expect(paths('scm-file/github-codeowners')).toEqual(['.github/CODEOWNERS']);
    expect(paths('scm-file/gitlab-mr-template')).toEqual([
      '.gitlab/merge_request_templates/Default.md',
    ]);
    expect(paths('scm-file/gitlab-issue-templates').sort()).toEqual([
      '.gitlab/issue_templates/Bug.md',
      '.gitlab/issue_templates/Feature.md',
    ]);
  });

  it('keeps the templates free of tool branding', () => {
    for (const component of catalog.byKind('scm-file')) {
      for (const file of component.files) {
        expect(file.content.toLowerCase(), file.path).not.toMatch(/claude|clonk|anthropic/);
      }
    }
  });
});

describe('other extras', () => {
  it('the MCP server is pinned to an exact version and documents its network use', () => {
    const component = catalog.get('mcp/context7');
    const servers = (
      component?.merge['.mcp.json'] as { mcpServers: Record<string, { args: string[] }> }
    ).mcpServers;
    expect(servers['context7']?.args.join(' ')).toMatch(/@upstash\/context7-mcp@\d+\.\d+\.\d+$/);
    expect(component?.tradeoffs).toContain('contacts');
  });

  it('pre-commit uses only local hooks, so nothing external needs trusting', () => {
    const doc = parse(content('repo-file/pre-commit', '.pre-commit-config.yaml')) as {
      repos: { repo: string }[];
    };
    expect(doc.repos.every((r) => r.repo === 'local')).toBe(true);
  });

  it('the secrets config ships with the wrapper so the toolchain command works', () => {
    expect(content('hook/run-tool', '.betterleaks.toml')).toContain('useDefault = true');
  });

  it('the changelog starts with an Unreleased section', () => {
    expect(content('repo-file/changelog', 'CHANGELOG.md')).toContain('## [Unreleased]');
  });
});

describe('security-auditor agent', () => {
  const path = '.claude/agents/security-auditor.md';
  const tools = (): string[] =>
    (/^tools: (.*)$/m.exec(content('agent/security-auditor', path))?.[1] ?? '')
      .split(',')
      .map((t) => t.trim());

  it('is custom-only', () => {
    const c = catalog.get('agent/security-auditor');
    expect(c).toBeDefined();
    expect(c?.presets).not.toContain('minimal');
    expect(c?.presets).not.toContain('default');
  });

  it('is read-only and cross-references the security-review skill', () => {
    expect(tools()).toEqual(['Read', 'Grep', 'Glob', 'Bash']);
    expect(tools()).not.toContain('Write');
    expect(tools()).not.toContain('Edit');
    expect(content('agent/security-auditor', path)).toContain('security-review');
    expect(catalog.get('agent/security-auditor')?.summary).toBeDefined();
  });
});

describe('test-writer agent', () => {
  const path = '.claude/agents/test-writer.md';

  it('is custom-only', () => {
    const c = catalog.get('agent/test-writer');
    expect(c).toBeDefined();
    expect(c?.presets).not.toContain('minimal');
    expect(c?.presets).not.toContain('default');
  });

  it('writes tests only and cross-references test-runner', () => {
    const text = content('agent/test-writer', path);
    expect(text).toMatch(/^tools: Read, Grep, Glob, Bash, Write, Edit$/m);
    expect(text).toContain('test-runner');
    expect(text).toContain('run-tool.sh test');
    expect(text).toMatch(/never change production code/);
  });
});

describe('agent-routing skill', () => {
  it('routes to the test-writer and security-auditor agents', () => {
    const text = content('skill/agent-routing', '.claude/skills/agent-routing/SKILL.md');
    expect(text).toContain('`test-writer` agent');
    expect(text).toContain('`security-auditor` agent');
  });
});

describe('repo-file/adr', () => {
  const adr = '0001-record-architecture-decisions.md';

  it('is custom-only: in no preset', () => {
    expect(catalog.get('repo-file/adr')?.presets).toEqual(['custom']);
  });

  it('ships the first record and the template in the Nygard format', () => {
    const paths = catalog.get('repo-file/adr')?.files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining([`docs/adr/${adr}`, 'docs/adr/template.md']));
    expect(content('repo-file/adr', `docs/adr/${adr}`)).toContain(
      '# 1. Record architecture decisions',
    );
    for (const heading of ['## Status', '## Context', '## Decision', '## Consequences']) {
      expect(content('repo-file/adr', 'docs/adr/template.md')).toContain(heading);
    }
  });

  it('tells Claude where the records live', () => {
    expect(catalog.get('repo-file/adr')?.claudeMd).toContain('docs/adr');
  });

  it('leaves an edited record alone when installed again', async () => {
    const root = mkdtempSync(join(tmpdir(), 'clonk-adr-'));
    try {
      const component = catalog.get('repo-file/adr');
      if (component === undefined) throw new Error('repo-file/adr is missing');
      const components = [component];
      const config = {
        schemaVersion: 1,
        preset: 'custom',
        scm: 'github',
        stack: null,
        gitFlow: 'main',
      } as const;
      await applyInstall(root, await planInstall(root, components), {
        clonkVersion: '0.0.0',
        config,
      });
      const target = join(root, 'docs', 'adr', adr);
      writeFileSync(target, '# 1. My own wording\n');

      const plan = await planInstall(root, components);
      expect(plan.changes.find((c) => c.path === `docs/adr/${adr}`)?.action).toBe('conflict');
      await applyInstall(root, plan, { clonkVersion: '0.0.0', config });
      expect(readFileSync(target, 'utf8')).toBe('# 1. My own wording\n');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
