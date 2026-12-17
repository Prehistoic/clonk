import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { inspectProject } from '../src/core/state.js';
import { listBackups } from '../src/core/backup.js';
import { runBackup, runDelete, runRepair, runRestore } from '../src/commands/maintenance.js';
import { FakePrompter } from './helpers/fake-prompter.js';

const REVIEW = '.claude/commands/review.md';
let root: string;
let catalog: Catalog;
let out: string[];
let err: string[];
const io = () => ({ out: (t: string) => out.push(t), err: (t: string) => err.push(t) });
const base = () => ({ projectRoot: root, clonkVersion: '0.5.0', io: io() });

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-maint-'));
  out = [];
  err = [];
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

/** Every file in the project except backups, as path -> content. */
function snapshot(): Record<string, string> {
  const result: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const rel = relative(root, full);
      if (rel === '.clonk/backups') continue;
      if (statSync(full).isDirectory()) walk(full);
      else result[rel] = readFileSync(full, 'utf8');
    }
  };
  walk(root);
  return result;
}

describe('backup and restore', () => {
  it('fails outside a clonk project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    expect(await runBackup({ ...base(), projectRoot: empty })).toBe(1);
    rmSync(empty, { recursive: true });
  });

  it('lists a manual backup and restores it after an edit', async () => {
    expect(await runBackup(base())).toBe(0);
    const id = (await listBackups(root)).backups[0]?.id ?? '';
    write(REVIEW, 'ruined\n');
    out = [];
    expect(await runRestore({ ...base(), list: true })).toBe(0);
    expect(out.join('\n')).toContain(id);
    const prompter = new FakePrompter([id, true]);
    expect(await runRestore({ ...base(), prompter })).toBe(0);
    expect(read(REVIEW)).not.toBe('ruined\n');
  });

  it('writes nothing when the restore is declined', async () => {
    await runBackup(base());
    write(REVIEW, 'mine\n');
    const prompter = new FakePrompter([(await listBackups(root)).backups[0]?.id, false]);
    expect(await runRestore({ ...base(), prompter })).toBe(130);
    expect(read(REVIEW)).toBe('mine\n');
  });

  it('refuses to restore without a terminal', async () => {
    expect(await runRestore(base())).toBe(1);
    expect(err.join()).toContain('--list');
  });
});

describe('delete', () => {
  it('removes clean files and sections, keeps edits, and is fully undoable', async () => {
    write('CLAUDE.md', `Mine\n\n${read('CLAUDE.md')}`);
    write('.claude/rules/conventional-commits.md', 'edited by me\n');
    const before = snapshot();

    const prompter = new FakePrompter([true]);
    expect(await runDelete({ ...base(), catalog, prompter })).toBe(0);
    const after = snapshot();
    expect(after[REVIEW]).toBeUndefined();
    expect(after['.claude/rules/conventional-commits.md']).toBe('edited by me\n');
    expect(after['CLAUDE.md']).toContain('Mine');
    expect(after['CLAUDE.md']).not.toContain('clonk:begin');
    expect(after['.clonk/manifest.json']).toBeUndefined();
    expect(after['.claude/settings.json']).toBeDefined();

    const id = (await listBackups(root)).backups.find((b) => b.label === 'delete')?.id ?? '';
    const restore = new FakePrompter([id, true]);
    expect(await runRestore({ ...base(), prompter: restore })).toBe(0);
    expect(snapshot()).toEqual(before);
  });

  it('does nothing when declined', async () => {
    const before = snapshot();
    expect(await runDelete({ ...base(), catalog, prompter: new FakePrompter([false]) })).toBe(130);
    expect(snapshot()).toEqual(before);
  });

  it('needs a terminal', async () => {
    expect(await runDelete({ ...base(), catalog })).toBe(1);
  });
});

describe('repair', () => {
  it('has nothing to do when the records are fine', async () => {
    expect(await runRepair({ ...base(), catalog })).toBe(0);
    expect(out.join()).toContain('nothing to repair');
  });

  it('rebuilds a destroyed manifest from what is on disk, without touching files', async () => {
    write(REVIEW, `${read(REVIEW)}my addition\n`);
    const before = { ...snapshot() };
    rmSync(join(root, '.clonk/manifest.json'));
    rmSync(join(root, '.clonk/base'), { recursive: true });
    rmSync(join(root, '.clonk/config.json'));

    expect(await runRepair({ ...base(), catalog, dryRun: true })).toBe(0);
    expect(out.join('\n')).toContain('Dry run');

    const prompter = new FakePrompter([true]);
    expect(await runRepair({ ...base(), catalog, prompter })).toBe(0);
    const inspected = await inspectProject(root, catalog);
    expect(inspected.status).toBe('ok');
    const files = inspected.status === 'ok' ? inspected.state.files : [];
    expect(files.length).toBeGreaterThan(0);
    // The edited review.md no longer matches its template, so it stays untracked.
    expect(files.map((f) => f.path)).not.toContain(REVIEW);
    for (const [path, content] of Object.entries(before)) {
      if (path.startsWith('.clonk/')) continue;
      expect(read(path)).toBe(content);
    }
  });

  it('restores a deleted tracked file after a backup', async () => {
    const original = read(REVIEW);
    rmSync(join(root, REVIEW));
    const backups = (await listBackups(root)).backups.length;

    expect(await runRepair({ ...base(), catalog, dryRun: true })).toBe(0);
    expect(out.join('\n')).toContain(REVIEW);
    expect(existsSync(join(root, REVIEW))).toBe(false);

    expect(await runRepair({ ...base(), catalog, prompter: new FakePrompter([true]) })).toBe(0);
    expect(read(REVIEW)).toBe(original);
    expect((await listBackups(root)).backups.length).toBe(backups + 1);
  });

  it('never overwrites a modified file while restoring a missing one', async () => {
    write(REVIEW, `${read(REVIEW)}my addition\n`);
    const edited = read(REVIEW);
    const other = '.claude/commands/commit.md';
    rmSync(join(root, other));

    expect(await runRepair({ ...base(), catalog, prompter: new FakePrompter([true]) })).toBe(0);
    expect(read(REVIEW)).toBe(edited);
    expect(existsSync(join(root, other))).toBe(true);
  });

  it('says nothing to repair once the missing files are back', async () => {
    rmSync(join(root, REVIEW));
    await runRepair({ ...base(), catalog, prompter: new FakePrompter([true]) });
    out.length = 0;
    expect(await runRepair({ ...base(), catalog })).toBe(0);
    expect(out.join()).toContain('nothing to repair');
  });

  it('refuses to write without a terminal', async () => {
    rmSync(join(root, '.clonk/manifest.json'));
    expect(await runRepair({ ...base(), catalog })).toBe(1);
  });
});
