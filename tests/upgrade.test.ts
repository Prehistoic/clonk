import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Catalog, type Component, createCatalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { inspectProject } from '../src/core/state.js';
import { type Resolution, applyUpgrade, planUpgrade } from '../src/core/upgrade.js';
import { runUpgrade } from '../src/commands/upgrade.js';
import { FakePrompter } from './helpers/fake-prompter.js';
import { CANCEL } from '../src/ui/prompter.js';

const REVIEW = '.claude/commands/review.md';
const SETTINGS = '.claude/settings.json';

let root: string;
let catalog: Catalog;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-upgrade-'));
  catalog = await loadCatalog();
  const components = catalog.components.filter((c) => c.presets.includes('default'));
  await applyInstall(root, await planInstall(root, components), {
    clonkVersion: '0.4.0',
    config: {
      schemaVersion: 1,
      preset: 'default',
      scm: 'github',
      stack: null,
      profile: 'standard',
    },
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const read = (p: string) => readFileSync(join(root, p), 'utf8');
const write = (p: string, c: string) => {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), c);
};

/** The catalog as a newer clonk would ship it: one component changed. */
function newer(id: string, change: (c: Component) => Component): Catalog {
  return createCatalog(catalog.components.map((c) => (c.id === id ? change(c) : c)));
}
const appendToFiles = (suffix: string) => (c: Component) => ({
  ...c,
  files: c.files.map((f) => ({ ...f, content: f.content + suffix })),
});

async function plan(cat: Catalog) {
  const result = await planUpgrade(root, cat);
  if (result.status !== 'ok') throw new Error(result.status);
  return result.plan;
}

describe('planUpgrade', () => {
  it('has nothing to do on a fresh install', async () => {
    const p = await plan(catalog);
    expect(p).toEqual({ items: [], kept: [], pinned: [], notes: [] });
  });

  it('updates an untouched file whose template changed, and records the new base', async () => {
    const next = newer('command/review', appendToFiles('New line\n'));
    const p = await plan(next);
    expect(p.items.map((i) => [i.path, i.action])).toEqual([[REVIEW, 'update']]);
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(read(REVIEW)).toMatch(/New line\n$/);
    const inspected = await inspectProject(root, next);
    expect(
      inspected.status === 'ok' && inspected.state.files.every((f) => f.health === 'clean'),
    ).toBe(true);
    expect((await plan(next)).items).toEqual([]);
  });

  it('leaves files you changed alone when the template did not change', async () => {
    write(REVIEW, 'mine\n');
    const p = await plan(catalog);
    expect(p.items).toEqual([]);
    expect(p.kept).toEqual([REVIEW]);
  });

  it('merges non-overlapping changes from you and the template', async () => {
    write(REVIEW, `My header\n${read(REVIEW)}`);
    const next = newer('command/review', appendToFiles('Template footer\n'));
    const p = await plan(next);
    expect(p.items[0]?.action).toBe('merge');
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(read(REVIEW).startsWith('My header\n')).toBe(true);
    expect(read(REVIEW)).toMatch(/Template footer\n$/);
  });

  describe('conflicts', () => {
    const overlapping = () => {
      const original = read(REVIEW);
      const lines = original.split('\n');
      const last = lines.map((l) => l.trim() !== '').lastIndexOf(true);
      write(REVIEW, lines.map((l, i) => (i === last ? 'MY LAST LINE' : l)).join('\n'));
      return newer('command/review', (c) => ({
        ...c,
        files: c.files.map((f) => ({
          ...f,
          content: f.content
            .split('\n')
            .map((l, i) => (i === last ? 'THEIR LAST LINE' : l))
            .join('\n'),
        })),
      }));
    };

    it('keeps your file unless told otherwise', async () => {
      const next = overlapping();
      const mine = read(REVIEW);
      const p = await plan(next);
      expect(p.items[0]?.action).toBe('conflict');
      const result = await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
      expect(read(REVIEW)).toBe(mine);
      expect(result.keptMine).toEqual([REVIEW]);
    });

    it.each<[Resolution, (content: string) => void]>([
      [
        'theirs',
        (c) => {
          expect(c).toContain('THEIR LAST LINE');
          expect(c).not.toContain('MY LAST');
        },
      ],
      [
        'markers',
        (c) => {
          expect(c).toContain('<<<<<<<');
          expect(c).toContain('MY LAST LINE');
        },
      ],
    ])('applies the %s resolution', async (choice, check) => {
      const next = overlapping();
      const p = await plan(next);
      await applyUpgrade(root, p, {
        clonkVersion: '0.5.0',
        resolutions: new Map([[REVIEW, choice]]),
      });
      check(read(REVIEW));
    });
  });

  it('merges new JSON entries and keeps entries you added', async () => {
    const settings = JSON.parse(read(SETTINGS)) as { permissions: { allow: string[] } };
    settings.permissions.allow.push('Bash(my-tool *)');
    write(SETTINGS, JSON.stringify(settings, null, 2));
    const next = newer('core/permissions', (c) => ({
      ...c,
      merge: {
        ...c.merge,
        [SETTINGS]: {
          ...(c.merge[SETTINGS] as object),
          permissions: {
            ...((c.merge[SETTINGS] as { permissions: object }).permissions as object),
            allow: [
              ...((c.merge[SETTINGS] as { permissions: { allow: string[] } }).permissions.allow ??
                []),
              'Bash(new-tool *)',
            ],
          },
        },
      },
    }));
    const p = await plan(next);
    expect(p.items.map((i) => i.path)).toEqual([SETTINGS]);
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    const allow = (JSON.parse(read(SETTINGS)) as { permissions: { allow: string[] } }).permissions
      .allow;
    expect(allow).toContain('Bash(my-tool *)');
    expect(allow).toContain('Bash(new-tool *)');
  });

  it('updates a managed section without touching the rest of CLAUDE.md', async () => {
    write('CLAUDE.md', `My notes\n\n${read('CLAUDE.md')}\nMore notes\n`);
    const next = newer('core/claude-md', (c) => ({
      ...c,
      claudeMd: `${c.claudeMd ?? ''}\n\nNew rule.`,
    }));
    const p = await plan(next);
    expect(p.items.map((i) => [i.path, i.action])).toEqual([['CLAUDE.md', 'update']]);
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(read('CLAUDE.md')).toContain('My notes');
    expect(read('CLAUDE.md')).toContain('More notes');
    expect(read('CLAUDE.md')).toContain('New rule.');
  });

  it('restores a missing file', async () => {
    rmSync(join(root, REVIEW));
    const p = await plan(catalog);
    expect(p.items.map((i) => [i.path, i.action])).toEqual([[REVIEW, 'restore']]);
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(existsSync(join(root, REVIEW))).toBe(true);
  });

  it('adds files a component now ships, but never over a different existing file', async () => {
    const next = newer('command/review', (c) => ({
      ...c,
      files: [
        ...c.files,
        {
          path: '.claude/commands/extra.md',
          content: '---\ndescription: x\n---\nx\n',
          executable: false,
        },
        { path: '.claude/commands/taken.md', content: 'theirs\n', executable: false },
      ],
    }));
    write('.claude/commands/taken.md', 'mine\n');
    const p = await plan(next);
    expect(p.items.map((i) => [i.path, i.action])).toEqual([['.claude/commands/extra.md', 'add']]);
    expect(p.notes.join()).toContain('taken.md');
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(read('.claude/commands/extra.md')).toContain('description: x');
    expect(read('.claude/commands/taken.md')).toBe('mine\n');
  });

  it('stops tracking files the templates no longer ship, leaving them on disk', async () => {
    const next = newer('command/review', (c) => ({ ...c, files: [] }));
    const p = await plan(next);
    expect(p.items.map((i) => [i.path, i.action])).toEqual([[REVIEW, 'untrack']]);
    await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    expect(existsSync(join(root, REVIEW))).toBe(true);
    expect(read('.clonk/manifest.json')).not.toContain(REVIEW);
    expect(existsSync(join(root, '.clonk/base', REVIEW))).toBe(false);
  });

  it('skips pinned paths', async () => {
    write('.clonk/overrides.json', JSON.stringify({ pinned: [REVIEW] }));
    const p = await plan(newer('command/review', appendToFiles('x\n')));
    expect(p.items).toEqual([]);
    expect(p.pinned).toEqual([REVIEW]);
  });

  it('rejects malformed overrides', async () => {
    write('.clonk/overrides.json', JSON.stringify({ pinned: ['../escape'] }));
    await expect(planUpgrade(root, catalog)).rejects.toThrow(/not allowed/);
    write('.clonk/overrides.json', '{"nope": 1}');
    await expect(planUpgrade(root, catalog)).rejects.toThrow(/unknown keys/);
  });

  it('can be undone from its backup', async () => {
    const before = read(REVIEW);
    const p = await plan(newer('command/review', appendToFiles('x\n')));
    const result = await applyUpgrade(root, p, { clonkVersion: '0.5.0' });
    const { restoreBackup } = await import('../src/core/backup.js');
    await restoreBackup(root, result.backupId, { clonkVersion: '0.5.0' });
    expect(read(REVIEW)).toBe(before);
  });
});

describe('runUpgrade', () => {
  const capture = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) } };
  };

  it('fails outside a clonk project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    const c = capture();
    expect(
      await runUpgrade({
        projectRoot: empty,
        clonkVersion: '0.5.0',
        catalog,
        io: c.io,
        dryRun: true,
      }),
    ).toBe(1);
    expect(c.err.join()).toContain('clonk init');
    rmSync(empty, { recursive: true });
  });

  it('says so when everything is up to date', async () => {
    const c = capture();
    expect(await runUpgrade({ projectRoot: root, clonkVersion: '0.5.0', catalog, io: c.io })).toBe(
      0,
    );
    expect(c.out.join()).toContain('Already up to date');
  });

  it('previews with --dry-run without writing', async () => {
    const next = newer('command/review', appendToFiles('x\n'));
    const before = read(REVIEW);
    const c = capture();
    expect(
      await runUpgrade({
        projectRoot: root,
        clonkVersion: '0.5.0',
        catalog: next,
        io: c.io,
        dryRun: true,
      }),
    ).toBe(0);
    expect(c.out.join('\n')).toMatch(/update\s+\.claude\/commands\/review\.md/);
    expect(read(REVIEW)).toBe(before);
  });

  it('refuses to write without a prompter', async () => {
    const next = newer('command/review', appendToFiles('x\n'));
    const c = capture();
    expect(
      await runUpgrade({ projectRoot: root, clonkVersion: '0.5.0', catalog: next, io: c.io }),
    ).toBe(1);
    expect(c.err.join()).toContain('--dry-run');
  });

  it('applies after confirmation', async () => {
    const next = newer('command/review', appendToFiles('x\n'));
    const prompter = new FakePrompter([true]);
    expect(
      await runUpgrade({ projectRoot: root, clonkVersion: '0.5.0', catalog: next, prompter }),
    ).toBe(0);
    expect(read(REVIEW)).toMatch(/x\n$/);
    expect(prompter.remaining).toBe(0);
  });

  it('writes nothing when the confirmation is declined or cancelled', async () => {
    const next = newer('command/review', appendToFiles('x\n'));
    const before = read(REVIEW);
    for (const answer of [false, CANCEL]) {
      const prompter = new FakePrompter([answer]);
      expect(
        await runUpgrade({ projectRoot: root, clonkVersion: '0.5.0', catalog: next, prompter }),
      ).toBe(130);
    }
    expect(read(REVIEW)).toBe(before);
  });

  it('asks how to resolve each conflict', async () => {
    write(REVIEW, read(REVIEW).replace(/\S[^\n]*$/m, 'MINE'));
    const next = newer('command/review', (c) => ({
      ...c,
      files: c.files.map((f) => ({ ...f, content: f.content.replace(/\S[^\n]*$/m, 'THEIRS') })),
    }));
    const prompter = new FakePrompter(['theirs', true]);
    expect(
      await runUpgrade({ projectRoot: root, clonkVersion: '0.5.0', catalog: next, prompter }),
    ).toBe(0);
    expect(read(REVIEW)).toContain('THEIRS');
    expect(prompter.asked[0]).toContain('conflicts');
  });
});
