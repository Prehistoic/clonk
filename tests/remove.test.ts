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
import { listBackups } from '../src/core/backup.js';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { runAdd } from '../src/commands/add.js';
import { runRemove } from '../src/commands/remove.js';
import { runRestore } from '../src/commands/maintenance.js';
import { FakePrompter } from './helpers/fake-prompter.js';

const REVIEW = '.claude/commands/review.md';
let root: string;
let catalog: Catalog;
const base = () => ({ projectRoot: root, clonkVersion: '1.1.0', catalog });

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-remove-'));
  catalog = await loadCatalog();
  const components = catalog.components.filter((c) => c.presets.includes('default'));
  await applyInstall(root, await planInstall(root, components), {
    clonkVersion: '1.0.0',
    config: { schemaVersion: 1, preset: 'default', scm: 'github', stack: null, gitFlow: 'main' },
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

describe('remove --all (what delete did)', () => {
  it('removes clean files and sections, keeps edits, and is fully undoable', async () => {
    write('CLAUDE.md', `Mine\n\n${read('CLAUDE.md')}`);
    write('.claude/rules/conventional-commits.md', 'edited by me\n');
    const before = snapshot();

    const prompter = new FakePrompter([true]);
    expect(await runRemove({ ...base(), all: true, prompter })).toBe(0);
    const after = snapshot();
    expect(after[REVIEW]).toBeUndefined();
    expect(after['.claude/rules/conventional-commits.md']).toBe('edited by me\n');
    expect(after['CLAUDE.md']).toContain('Mine');
    expect(after['CLAUDE.md']).not.toContain('clonk:begin');
    expect(after['.clonk/manifest.json']).toBeUndefined();
    expect(after['.claude/settings.json']).toBeDefined();

    const id = (await listBackups(root)).backups.find((b) => b.label === 'remove all')?.id ?? '';
    const restore = new FakePrompter([id, true]);
    expect(await runRestore({ ...base(), prompter: restore })).toBe(0);
    expect(snapshot()).toEqual(before);
  });

  it('does nothing when declined', async () => {
    const before = snapshot();
    const prompter = new FakePrompter([false]);
    expect(await runRemove({ ...base(), all: true, prompter })).toBe(130);
    expect(snapshot()).toEqual(before);
  });

  it('is what the all choice of the no-argument question does', async () => {
    const prompter = new FakePrompter(['all', true]);
    expect(await runRemove({ ...base(), prompter })).toBe(0);
    expect(existsSync(join(root, '.clonk/manifest.json'))).toBe(false);
  });

  it('cannot be combined with component names', async () => {
    const prompter = new FakePrompter([]);
    expect(await runRemove({ ...base(), all: true, ids: [REVIEW], prompter })).toBe(1);
  });
});

describe('remove a component', () => {
  it('removes it after confirmation, and a restore brings it back', async () => {
    const before = snapshot();
    const prompter = new FakePrompter([true]);
    expect(await runRemove({ ...base(), ids: ['command/review'], prompter })).toBe(0);
    expect(existsSync(join(root, REVIEW))).toBe(false);
    expect(prompter.shown('note')[0]).toContain(`delete          ${REVIEW}`);

    const id = (await listBackups(root)).backups.find((b) => b.label === 'remove')?.id ?? '';
    expect(await runRestore({ ...base(), prompter: new FakePrompter([id, true]) })).toBe(0);
    expect(snapshot()).toEqual(before);
  });

  it('asks which component when none is given', async () => {
    const prompter = new FakePrompter([
      (o: { choices: { value: string }[] }) => {
        expect(o.choices[0]?.value).toBe('all');
        expect(o.choices.map((c) => c.value)).toContain('command/review');
        return 'command/review';
      },
      true,
    ]);
    expect(await runRemove({ ...base(), prompter })).toBe(0);
    expect(existsSync(join(root, REVIEW))).toBe(false);
  });

  it('changes nothing when declined or cancelled', async () => {
    const before = snapshot();
    expect(
      await runRemove({ ...base(), ids: ['command/review'], prompter: new FakePrompter([false]) }),
    ).toBe(130);
    expect(snapshot()).toEqual(before);
  });

  it('refuses with a clear message when another component needs it', async () => {
    const add = new FakePrompter([true, true]);
    expect(await runAdd({ ...base(), ids: ['stack/go'], prompter: add })).toBe(0);
    const prompter = new FakePrompter([]);
    expect(await runRemove({ ...base(), ids: ['hook/run-tool'], prompter })).toBe(1);
    expect(prompter.shown('error')[0]).toContain('stack/go needs hook/run-tool');
    expect(prompter.shown('error')[0]).toContain('--force');
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(true);

    const forced = new FakePrompter([true]);
    expect(
      await runRemove({ ...base(), ids: ['hook/run-tool'], force: true, prompter: forced }),
    ).toBe(0);
    expect(forced.shown('warn')[0]).toContain('stack/go needs hook/run-tool');
  });

  it('reports a component that is not installed', async () => {
    const prompter = new FakePrompter([]);
    expect(await runRemove({ ...base(), ids: ['stack/go'], prompter })).toBe(1);
    expect(prompter.shown('error')[0]).toContain('not installed');
  });

  it('needs an initialised project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    try {
      const prompter = new FakePrompter([]);
      expect(
        await runRemove({ ...base(), projectRoot: empty, ids: ['rule/security'], prompter }),
      ).toBe(1);
      expect(prompter.shown('error')[0]).toContain('clonk init');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
