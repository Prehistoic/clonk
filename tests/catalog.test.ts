import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CatalogError, loadCatalog } from '../src/core/catalog.js';
import { planInstall } from '../src/core/install.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-catalog-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const VALID_META = `summary: Does a thing
description: |
  Longer text.
whenToUse: When needed.
tradeoffs: Costs something.
requires: [git]
presets: [default]
`;

const COMMAND_MD = `---
description: Do the thing
---

Body.
`;

function component(
  kind: string,
  name: string,
  options: { meta?: string; files?: Record<string, string>; claudeMd?: string } = {},
): string {
  const base = join(dir, 'components', kind, name);
  mkdirSync(base, { recursive: true });
  writeFileSync(join(base, 'component.yaml'), options.meta ?? VALID_META);
  for (const [path, content] of Object.entries(options.files ?? {})) {
    const full = join(base, 'files', path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  if (options.claudeMd !== undefined) writeFileSync(join(base, 'claude-md.md'), options.claudeMd);
  return base;
}

async function issuesFor(): Promise<string[]> {
  try {
    await loadCatalog(dir);
  } catch (error) {
    if (error instanceof CatalogError) return error.issues;
    throw error;
  }
  return [];
}

describe('loadCatalog', () => {
  it('loads a valid component and computes what it touches', async () => {
    component('command', 'thing', {
      meta: `${VALID_META}merge:\n  .claude/settings.json:\n    permissions:\n      allow: ['Bash(ls)']\n`,
      files: { '.claude/commands/thing.md': COMMAND_MD },
      claudeMd: 'Use /thing.\n',
    });
    const catalog = await loadCatalog(dir);
    const loaded = catalog.get('command/thing');
    expect(loaded).toMatchObject({
      id: 'command/thing',
      kind: 'command',
      name: 'thing',
      summary: 'Does a thing',
      requires: ['git'],
      presets: ['default'],
      claudeMd: 'Use /thing.',
      touches: ['.claude/commands/thing.md', '.claude/settings.json', 'CLAUDE.md'],
    });
    expect(loaded?.files[0]?.executable).toBe(false);
  });

  it('marks executable files', async () => {
    const base = component('hook', 'guard', { files: { '.claude/hooks/guard.sh': '#!/bin/sh\n' } });
    chmodSync(join(base, 'files', '.claude/hooks/guard.sh'), 0o755);
    const catalog = await loadCatalog(dir);
    expect(catalog.get('hook/guard')?.files[0]?.executable).toBe(true);
  });

  it('finds components by id or unique bare name, and suggests near matches', async () => {
    component('command', 'review', { files: { '.claude/commands/review.md': COMMAND_MD } });
    component('agent', 'review', {
      files: {
        '.claude/agents/review.md': '---\nname: review\ndescription: x\n---\nBody\n',
      },
    });
    component('command', 'plan', { files: { '.claude/commands/plan.md': COMMAND_MD } });
    const catalog = await loadCatalog(dir);
    expect(catalog.find('command/review')?.id).toBe('command/review');
    expect(catalog.find('plan')?.id).toBe('command/plan');
    expect(catalog.find('review')).toBeUndefined(); // ambiguous bare name
    expect(catalog.suggest('rev')).toEqual(['agent/review', 'command/review']);
  });

  it('loads an empty catalog', async () => {
    mkdirSync(join(dir, 'components'));
    expect((await loadCatalog(dir)).components).toEqual([]);
  });
});

describe('validation', () => {
  it('reports every missing metadata field at once, prefixed with the component id', async () => {
    component('command', 'bare', {
      meta: 'summary: x\n',
      files: { '.claude/commands/bare.md': COMMAND_MD },
    });
    const issues = await issuesFor();
    expect(issues).toEqual(
      expect.arrayContaining([
        'command/bare: description is required and must be non-empty text',
        'command/bare: whenToUse is required and must be non-empty text',
        'command/bare: tradeoffs is required and must be non-empty text',
      ]),
    );
  });

  it('collects problems from several components in one error', async () => {
    component('command', 'one', {
      meta: 'summary: x\n',
      files: { '.claude/commands/one.md': COMMAND_MD },
    });
    component('command', 'two', {
      meta: 'summary: y\n',
      files: { '.claude/commands/two.md': COMMAND_MD },
    });
    const issues = await issuesFor();
    expect(issues.some((i) => i.startsWith('command/one:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('command/two:'))).toBe(true);
  });

  it('rejects unknown metadata keys, so typos are caught', async () => {
    component('command', 'typo', {
      meta: `${VALID_META}whenToUsee: oops\n`,
      files: { '.claude/commands/typo.md': COMMAND_MD },
    });
    expect(await issuesFor()).toContain("command/typo: unknown key 'whenToUsee' in component.yaml");
  });

  it('rejects a long or multi-line summary', async () => {
    component('command', 'long', {
      meta: VALID_META.replace('Does a thing', 'x'.repeat(101)),
      files: { '.claude/commands/long.md': COMMAND_MD },
    });
    expect((await issuesFor()).join('\n')).toContain('summary must be a single line');
  });

  it('rejects invalid presets', async () => {
    component('command', 'p', {
      meta: VALID_META.replace('[default]', '[everything]'),
      files: { '.claude/commands/p.md': COMMAND_MD },
    });
    expect((await issuesFor()).join('\n')).toContain('presets must be a list drawn from');
  });

  it('rejects an unknown kind and a bad name', async () => {
    component('widget', 'a', { files: { 'x.md': 'x' } });
    component('command', 'Bad_Name', { files: { '.claude/commands/Bad_Name.md': COMMAND_MD } });
    const text = (await issuesFor()).join('\n');
    expect(text).toContain("unknown kind 'widget'");
    expect(text).toContain("name 'Bad_Name' must be lower-case");
  });

  it('rejects a component that installs nothing', async () => {
    component('command', 'empty');
    expect((await issuesFor()).join('\n')).toContain('installs nothing');
  });

  it('rejects files outside the allowed location for the kind', async () => {
    component('command', 'misplaced', { files: { 'commands/misplaced.md': COMMAND_MD } });
    expect((await issuesFor()).join('\n')).toContain('not an allowed location for a command');
  });

  it('rejects files in clonk-reserved state directories', async () => {
    component('repo-file', 'sneaky', { files: { '.clonk/manifest.json': '{}' } });
    expect((await issuesFor()).join('\n')).toContain('reserves for its own state');
  });

  it('rejects an unsafe merge target', async () => {
    component('mcp', 'x', { meta: `${VALID_META}merge:\n  ../escape.json:\n    a: 1\n` });
    expect((await issuesFor()).join('\n')).toContain('unsafe path');
  });

  it('accepts requiredCommands and rejects anything but command names', async () => {
    const merge = 'merge:\n  settings.json:\n    a: 1\n';
    component('user', 'ok', { meta: `${VALID_META}requiredCommands: [rtk, git-lfs]\n${merge}` });
    const catalog = await loadCatalog(dir);
    expect(catalog.get('user/ok')?.requiredCommands).toEqual(['rtk', 'git-lfs']);
    rmSync(join(dir, 'components'), { recursive: true });
    for (const bad of ['rtk', '[rtk; rm -rf]', '[../rtk]', '[""]', '[1]']) {
      component('user', 'bad', {
        meta: `${VALID_META}requiredCommands: ${bad}\n${merge}`,
      });
      expect((await issuesFor()).join('\n')).toContain('requiredCommands must be a list');
    }
  });

  it('defaults requiredCommands to none', async () => {
    component('rule', 'plain', { files: { '.claude/rules/plain.md': 'a' } });
    expect((await loadCatalog(dir)).get('rule/plain')?.requiredCommands).toEqual([]);
  });

  it('rejects two components installing the same file', async () => {
    component('rule', 'one', { files: { '.claude/rules/shared.md': 'a' } });
    component('rule', 'two', { files: { '.claude/rules/shared.md': 'b' } });
    expect((await issuesFor()).join('\n')).toContain('is also installed by rule/one');
  });

  it('allows one file for components that declare each other exclusive', async () => {
    component('repo-file', 'one', {
      meta: `${VALID_META}exclusiveWith: [repo-file/two]\n`,
      files: { 'x.json': 'a' },
    });
    component('repo-file', 'two', {
      meta: `${VALID_META}exclusiveWith: [repo-file/one]\n`,
      files: { 'x.json': 'b' },
    });
    expect(await issuesFor()).toEqual([]);
  });

  it('refuses to plan an install of two exclusive components', async () => {
    component('repo-file', 'one', {
      meta: `${VALID_META}exclusiveWith: [repo-file/two]\n`,
      files: { 'x.json': 'a' },
    });
    component('repo-file', 'two', {
      meta: `${VALID_META}exclusiveWith: [repo-file/one]\n`,
      files: { 'x.json': 'b' },
    });
    const catalog = await loadCatalog(dir);
    const both = catalog.components;
    await expect(planInstall(dir, both)).rejects.toThrow('cannot be installed together');
    await expect(planInstall(dir, both.slice(0, 1))).resolves.toBeDefined();
  });

  it('rejects an exclusiveWith that is not mutual', async () => {
    component('repo-file', 'one', {
      meta: `${VALID_META}exclusiveWith: [repo-file/two]\n`,
      files: { 'x.json': 'a' },
    });
    component('repo-file', 'two', { files: { 'x.json': 'b' } });
    const issues = (await issuesFor()).join('\n');
    expect(issues).toContain("exclusiveWith 'repo-file/two' must exist and list it back");
    expect(issues).toContain('is also installed by');
  });

  it('requires frontmatter on commands, agents and skills', async () => {
    component('command', 'nofm', { files: { '.claude/commands/nofm.md': 'just text' } });
    component('agent', 'noname', {
      files: { '.claude/agents/noname.md': '---\ndescription: x\n---\nBody\n' },
    });
    component('skill', 'wrong', {
      files: { '.claude/skills/wrong/SKILL.md': '---\nname: other\ndescription: x\n---\nBody\n' },
    });
    const text = (await issuesFor()).join('\n');
    expect(text).toContain('.claude/commands/nofm.md needs YAML frontmatter');
    expect(text).toContain("frontmatter is missing 'name'");
    expect(text).toContain("frontmatter name must be 'wrong'");
  });
});

describe('gitignore contributions', () => {
  it('are loaded and counted in what the component touches', async () => {
    component('core', 'ignore', {
      meta: `${VALID_META}gitignore:\n  - .env\n  - '!.env.example'\n`,
    });
    const loaded = (await loadCatalog(dir)).get('core/ignore');
    expect(loaded?.gitignore).toEqual(['.env', '!.env.example']);
    expect(loaded?.touches).toEqual(['.gitignore']);
  });

  it('must be single-line patterns', async () => {
    component('core', 'bad', { meta: `${VALID_META}gitignore:\n  - "a\\nb"\n` });
    expect((await issuesFor()).join('\n')).toContain(
      'gitignore must be a list of single-line patterns',
    );
  });
});

describe('bundled templates', () => {
  it('load without errors and every component is documented', async () => {
    const catalog = await loadCatalog();
    expect(catalog.components.length).toBeGreaterThan(0);
    for (const c of catalog.components) {
      expect(c.summary).not.toBe('');
      expect(c.description).not.toBe('');
      expect(c.whenToUse).not.toBe('');
      expect(c.tradeoffs).not.toBe('');
    }
  });
});
