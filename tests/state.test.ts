import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Catalog, type Component, createCatalog, loadCatalog } from '../src/core/catalog.js';
import { baseComponents } from './helpers/base-components.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { inspectProject, jsonContains, type FileState } from '../src/core/state.js';

let root: string;
let catalog: Catalog;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-state-'));
  catalog = await loadCatalog();
  const components = baseComponents(catalog);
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

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const read = (p: string) => readFileSync(join(root, p), 'utf8');
const write = (p: string, c: string) => {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), c);
};

async function health(
  catalogOverride: Catalog = catalog,
): Promise<Record<string, FileState['health']>> {
  const result = await inspectProject(root, catalogOverride);
  if (result.status !== 'ok') throw new Error(`inspect returned ${result.status}`);
  return Object.fromEntries(result.state.files.map((f) => [f.path, f.health]));
}

/** A catalog in which one component's file has different content, as after a clonk upgrade. */
function catalogWithNewTemplate(id: string, transform: (content: string) => string): Catalog {
  const components: Component[] = catalog.components.map((c) =>
    c.id !== id
      ? c
      : { ...c, files: c.files.map((f) => ({ ...f, content: transform(f.content) })) },
  );
  return createCatalog(components);
}

describe('inspectProject', () => {
  it('reports a fresh install as clean', async () => {
    expect(Object.values(await health())).toEqual(Array(7).fill('clean'));
  });

  it('reports a project without clonk as not initialised', async () => {
    rmSync(join(root, '.clonk'), { recursive: true });
    expect(await inspectProject(root, catalog)).toEqual({ status: 'not-initialised' });
  });

  it('reports a damaged manifest as broken', async () => {
    write('.clonk/manifest.json', '{oops');
    const result = await inspectProject(root, catalog);
    expect(result.status).toBe('broken');
  });

  it('loads the config, and says when it is damaged', async () => {
    const ok = await inspectProject(root, catalog);
    expect(ok.status === 'ok' && ok.state.config?.preset).toBe('default');
    write('.clonk/config.json', 'nope');
    const bad = await inspectProject(root, catalog);
    expect(bad.status === 'ok' && bad.state.configProblem).toContain('damaged');
  });
});

describe('local changes', () => {
  it('flags an edited file as modified', async () => {
    write('.claude/commands/review.md', `${read('.claude/commands/review.md')}\nExtra.\n`);
    expect((await health())['.claude/commands/review.md']).toBe('modified');
  });

  it('flags a deleted file as missing', async () => {
    rmSync(join(root, '.claude/commands/review.md'));
    expect((await health())['.claude/commands/review.md']).toBe('missing');
  });

  it('ignores edits outside the managed section of CLAUDE.md', async () => {
    write('CLAUDE.md', `# My notes\n\n${read('CLAUDE.md')}\nMore of mine.\n`);
    expect((await health())['CLAUDE.md']).toBe('clean');
  });

  it('flags an edit inside the managed section', async () => {
    write('CLAUDE.md', read('CLAUDE.md').replace('Plan before', 'Never plan before'));
    expect((await health())['CLAUDE.md']).toBe('modified');
  });

  it('flags a CLAUDE.md whose managed section was removed as missing', async () => {
    write('CLAUDE.md', '# Just mine\n');
    expect((await health())['CLAUDE.md']).toBe('missing');
  });

  it('accepts extra permissions in settings.json but flags a removed deny rule', async () => {
    const settings = JSON.parse(read('.claude/settings.json'));
    settings.permissions.allow.push('Bash(make)');
    settings.extra = true;
    write('.claude/settings.json', JSON.stringify(settings));
    expect((await health())['.claude/settings.json']).toBe('clean');

    settings.permissions.deny = settings.permissions.deny.filter(
      (r: string) => r !== 'Read(./.env)',
    );
    write('.claude/settings.json', JSON.stringify(settings));
    expect((await health())['.claude/settings.json']).toBe('modified');
  });

  it('flags a settings.json that is no longer valid JSON, and says why', async () => {
    write('.claude/settings.json', '{ broken');
    const result = await inspectProject(root, catalog);
    if (result.status !== 'ok') throw new Error('expected ok');
    const file = result.state.files.find((f) => f.path === '.claude/settings.json');
    expect(file?.health).toBe('modified');
    expect(file?.problems.join(' ')).toContain('not valid JSON');
  });
});

describe('template changes', () => {
  it('reports an untouched file as outdated when the template changed', async () => {
    const newer = catalogWithNewTemplate('command/review', (c) => `${c}\nNew step.\n`);
    const states = await health(newer);
    expect(states['.claude/commands/review.md']).toBe('outdated');
    expect(states['CLAUDE.md']).toBe('clean');
  });

  it('reports a conflict when you and the template both changed the file', async () => {
    write('.claude/commands/review.md', `${read('.claude/commands/review.md')}\nMine.\n`);
    const newer = catalogWithNewTemplate('command/review', (c) => `${c}\nTheirs.\n`);
    expect((await health(newer))['.claude/commands/review.md']).toBe('conflicted');
  });

  it('keeps reporting local edits when the template did not change', async () => {
    write('.claude/commands/review.md', 'mine');
    expect((await health())['.claude/commands/review.md']).toBe('modified');
  });

  it('lists components this version of clonk no longer ships', async () => {
    const without = createCatalog(
      catalog.components.filter((c) => c.id !== 'rule/conventional-commits'),
    );
    const result = await inspectProject(root, without);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.state.unknownComponents).toEqual(['rule/conventional-commits']);
    const file = result.state.files.find((f) => f.path === '.claude/rules/commit-messages.md');
    expect(file?.next).toBeNull();
    expect(file?.health).toBe('clean');
  });
});

describe('integrity problems', () => {
  it('reports a missing base copy', async () => {
    rmSync(join(root, '.clonk/base/.claude/commands/review.md'));
    const result = await inspectProject(root, catalog);
    if (result.status !== 'ok') throw new Error('expected ok');
    const file = result.state.files.find((f) => f.path === '.claude/commands/review.md');
    expect(file?.problems.join(' ')).toContain('base copy');
    expect(file?.base).toBeNull();
  });

  it('reports a base copy that does not match the manifest', async () => {
    write('.clonk/base/.claude/commands/review.md', 'tampered');
    const result = await inspectProject(root, catalog);
    if (result.status !== 'ok') throw new Error('expected ok');
    const file = result.state.files.find((f) => f.path === '.claude/commands/review.md');
    expect(file?.problems.join(' ')).toContain('does not match the manifest');
  });
});

describe('jsonContains', () => {
  it.each([
    [{ a: 1, b: 2 }, { a: 1 }, true],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    [{ list: [1, 2, 3] }, { list: [2] }, true],
    [{ list: [1] }, { list: [1, 2] }, false],
    [{ a: { b: { c: 1 } } }, { a: { b: {} } }, true],
    [{ a: 1 }, { a: 2 }, false],
    [{ a: [1] }, { a: { x: 1 } }, false],
    [{}, undefined, true],
    [undefined, { a: 1 }, false],
  ])('%j contains %j -> %s', (actual, wanted, expected) => {
    expect(jsonContains(actual, wanted)).toBe(expected);
  });
});
