import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import {
  ComponentError,
  addableComponents,
  applyRemove,
  planAdd,
  planRemove,
  subtractJson,
} from '../src/core/components.js';
import { loadProjectConfig, type ProjectConfig } from '../src/core/config.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { loadManifest } from '../src/core/manifest.js';
import { inspectProject } from '../src/core/state.js';

let root: string;
let catalog: Catalog;
const config: ProjectConfig = {
  schemaVersion: 1,
  preset: 'default',
  scm: 'github',
  stack: null,
  gitFlow: 'main',
};
const read = (p: string) => readFileSync(join(root, p), 'utf8');

async function install(ids: string[], cfg: ProjectConfig = config) {
  const components = ids.flatMap((id) => catalog.get(id) ?? []);
  await applyInstall(root, await planInstall(root, components), {
    clonkVersion: '1.0.0',
    config: cfg,
  });
}

/** Adds through the same engine the command uses. */
async function add(ids: string[]) {
  const planned = await planAdd(root, catalog, ids);
  if (planned.status !== 'ok') throw new Error(planned.status);
  await applyInstall(root, planned.plan, {
    clonkVersion: '1.1.0',
    config: planned.config,
    manifest: planned.manifest,
    label: 'add',
  });
  return planned;
}

async function remove(ids: string[], force = false) {
  const planned = await planRemove(root, catalog, ids, { force });
  if (planned.status !== 'ok') throw new Error(planned.status);
  return { planned, result: await applyRemove(root, planned.plan, '1.1.0') };
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-components-'));
  catalog = await loadCatalog();
  await install(['core/claude-md', 'core/permissions', 'core/gitignore', 'command/review']);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('subtractJson', () => {
  it('removes only the fragment, keeps what others contribute, prunes empty parents', () => {
    const actual = { a: { list: [1, 2, 3], own: true }, b: { x: 1 }, mine: 'yes' };
    const fragment = { a: { list: [1, 2] }, b: { x: 1 } };
    expect(subtractJson(actual, fragment, { a: { list: [2] } })).toEqual({
      a: { list: [2, 3], own: true },
      mine: 'yes',
    });
  });

  it('returns undefined when nothing is left', () => {
    expect(subtractJson({ a: { b: 1 } }, { a: { b: 1 } }, undefined)).toBeUndefined();
  });
});

describe('planAdd', () => {
  it('adds a component, records it, and shows in the manifest like any other', async () => {
    const planned = await add(['rule/security']);
    expect(planned.requested.map((c) => c.id)).toEqual(['rule/security']);
    expect(existsSync(join(root, '.claude/rules/security.md'))).toBe(true);
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    expect(loaded.manifest.files['.claude/rules/security.md']?.components).toEqual([
      'rule/security',
    ]);
    // What was installed before is still tracked.
    expect(loaded.manifest.files['.claude/commands/review.md']).toBeDefined();
    const state = await inspectProject(root, catalog);
    if (state.status !== 'ok') throw new Error('state');
    expect(state.state.files.every((f) => f.health === 'clean')).toBe(true);
  });

  it('merges shared files, keeping the records of what was installed', async () => {
    await add(['hook/guard-sensitive']);
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    expect(loaded.manifest.files['.claude/settings.json']?.components).toEqual([
      'core/permissions',
      'hook/guard-sensitive',
    ]);
    expect(read('.claude/settings.json')).toContain('guard-sensitive');
    expect(read('.claude/settings.json')).toContain('"permissions"');
  });

  it('offers the run-tool wrapper with a stack and records the stack', async () => {
    const planned = await add(['stack/go']);
    expect(planned.dependencies.map((c) => c.id)).toEqual(['hook/run-tool']);
    expect(planned.config.stack).toBe('go');
    const saved = await loadProjectConfig(root);
    expect(saved.status === 'ok' && saved.config.stack).toBe('go');
  });

  it('pulls in a required component id', async () => {
    const planned = await planAdd(root, catalog, ['hook/commit-gate']);
    if (planned.status !== 'ok') throw new Error(planned.status);
    expect(planned.dependencies.map((c) => c.id)).toContain('hook/run-tool');
  });

  it('refuses the other git flow rule and renovate file', async () => {
    await expect(planAdd(root, catalog, ['rule/gitflow'])).rejects.toThrow(/'release' git flow/);
    await expect(planAdd(root, catalog, ['repo-file/renovate-release'])).rejects.toThrow(
      /Use repo-file\\/renovate instead/,
    );
  });

  it('refuses components that exclude an installed one', async () => {
    await add(['repo-file/renovate']);
    await expect(planAdd(root, catalog, ['repo-file/renovate-release'])).rejects.toThrow(
      ComponentError,
    );
  });

  it('refuses a second stack', async () => {
    await add(['stack/go']);
    await expect(planAdd(root, catalog, ['stack/python'])).rejects.toThrow(/stack is 'go'/);
  });

  it('refuses unknown names with suggestions, and user-level components', async () => {
    await expect(planAdd(root, catalog, ['rule/securit'])).rejects.toThrow(/rule\/security/);
    await expect(planAdd(root, catalog, ['nope'])).rejects.toThrow(/Unknown component/);
    const user = catalog.components.find((c) => c.kind === 'user');
    if (user !== undefined) {
      await expect(planAdd(root, catalog, [user.id])).rejects.toThrow(/user-level/);
    }
  });

  it('reports what is installed already, and not-initialised projects', async () => {
    const planned = await planAdd(root, catalog, ['command/review']);
    if (planned.status !== 'ok') throw new Error(planned.status);
    expect(planned.alreadyInstalled.map((c) => c.id)).toEqual(['command/review']);
    expect(planned.plan.changes).toEqual([]);
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    try {
      expect((await planAdd(empty, catalog, ['rule/security'])).status).toBe('not-initialised');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('lists only what can be added', async () => {
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    const installed = new Set(Object.values(loaded.manifest.files).flatMap((e) => e.components));
    const ids = addableComponents(catalog, installed, config).map((c) => c.id);
    expect(ids).toContain('rule/security');
    expect(ids).not.toContain('command/review');
    expect(ids).not.toContain('rule/gitflow');
    expect(ids).not.toContain('repo-file/renovate-release');
    expect(ids.some((id) => id.startsWith('user/'))).toBe(false);
  });
});

describe('planRemove', () => {
  it('removes a component file and its record, and is undoable via backup', async () => {
    await add(['rule/security']);
    const { result } = await remove(['rule/security']);
    expect(existsSync(join(root, '.claude/rules/security.md'))).toBe(false);
    expect(existsSync(join(root, '.claude/rules'))).toBe(false);
    expect(existsSync(join(root, '.clonk/base/.claude/rules/security.md'))).toBe(false);
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    expect(loaded.manifest.files['.claude/rules/security.md']).toBeUndefined();
    expect(loaded.manifest.files['.claude/commands/review.md']).toBeDefined();
    expect(result.backupId).not.toBe('');
  });

  it('keeps a file you changed and stops tracking it', async () => {
    await add(['rule/security']);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(join(root, '.claude/rules/security.md'), 'mine\n');
    const { planned } = await remove(['rule/security']);
    expect(planned.plan.items.find((i) => i.path.endsWith('security.md'))?.action).toBe('keep');
    expect(read('.claude/rules/security.md')).toBe('mine\n');
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    expect(loaded.manifest.files['.claude/rules/security.md']).toBeUndefined();
  });

  it('takes only its entries out of shared files', async () => {
    await add(['hook/guard-sensitive']);
    const before = JSON.parse(read('.claude/settings.json')) as Record<string, unknown>;
    expect(before['hooks']).toBeDefined();
    await remove(['hook/guard-sensitive']);
    const after = JSON.parse(read('.claude/settings.json')) as Record<string, unknown>;
    expect(after['hooks']).toBeUndefined();
    expect(after['permissions']).toEqual(before['permissions']);
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('manifest');
    expect(loaded.manifest.files['.claude/settings.json']?.components).toEqual([
      'core/permissions',
    ]);
    const state = await inspectProject(root, catalog);
    if (state.status !== 'ok') throw new Error('state');
    expect(state.state.files.every((f) => f.health === 'clean')).toBe(true);
  });

  it('updates managed sections of CLAUDE.md and .gitignore, and keeps your text', async () => {
    await add(['stack/go']);
    expect(read('CLAUDE.md')).toContain('go');
    const beforeSection = read('CLAUDE.md');
    await remove(['stack/go']);
    expect(read('CLAUDE.md')).not.toBe(beforeSection);
    expect(read('CLAUDE.md')).toContain('clonk:begin');
    const state = await inspectProject(root, catalog);
    if (state.status !== 'ok') throw new Error('state');
    expect(state.state.files.every((f) => f.health === 'clean')).toBe(true);
  });

  it('clears the stack in the config when the stack is removed', async () => {
    await add(['stack/go']);
    await remove(['stack/go']);
    const saved = await loadProjectConfig(root);
    expect(saved.status === 'ok' && saved.config.stack).toBe(null);
  });

  it('refuses to remove what another component needs, unless forced', async () => {
    await add(['stack/go']);
    await expect(planRemove(root, catalog, ['hook/run-tool'])).rejects.toThrow(
      /stack\/go needs hook\/run-tool[\s\S]*--force/,
    );
    const { planned } = await remove(['hook/run-tool'], true);
    expect(planned.plan.dependents.map((d) => d.id)).toEqual(['stack/go']);
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(false);
  });

  it('refuses something that is not installed', async () => {
    await expect(planRemove(root, catalog, ['rule/security'])).rejects.toThrow(/not installed/);
  });
});
