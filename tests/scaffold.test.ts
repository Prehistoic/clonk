import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listBackups } from '../src/core/backup.js';
import { type Component, loadCatalog } from '../src/core/catalog.js';
import { baseComponents } from './helpers/base-components.js';
import { loadProjectConfig, type ProjectConfig } from '../src/core/config.js';
import { sha256 } from '../src/core/hash.js';
import { applyInstall, InstallError, isInitialised, planInstall } from '../src/core/install.js';
import { loadManifest } from '../src/core/manifest.js';

const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
const config: ProjectConfig = {
  schemaVersion: 1,
  preset: 'default',
  scm: 'github',
  stack: 'python',
  profile: 'standard',
};
const options = { clonkVersion: '0.3.0', config };

let dir: string;
let root: string;
let components: Component[];

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-scaffold-'));
  root = join(dir, 'my-project');
  mkdirSync(root);
  components = baseComponents(await loadCatalog());
});

afterEach(() => {
  spawnChmod();
  rmSync(dir, { recursive: true, force: true });
});

function spawnChmod(): void {
  try {
    chmodSync(join(root, '.claude', 'commands'), 0o755);
  } catch {
    // directory may not exist; nothing to restore
  }
}

const read = (path: string) => readFileSync(join(root, path), 'utf8');
const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const change = (plan: Awaited<ReturnType<typeof planInstall>>, path: string) => {
  const found = plan.changes.find((c) => c.path === path);
  if (found === undefined) throw new Error(`no planned change for ${path}`);
  return found;
};

describe('planInstall on an empty project', () => {
  it('plans to create every file, and writes nothing', async () => {
    const plan = await planInstall(root, components);
    expect(plan.changes.map((c) => c.path)).toEqual([
      '.claude/commands/review.md',
      '.claude/hooks/guard-sensitive.sh',
      '.claude/rules/commit-messages.md',
      '.claude/settings.json',
      '.claude/statusline.sh',
      '.gitignore',
      'CLAUDE.md',
    ]);
    expect(plan.changes.every((c) => c.action === 'create')).toBe(true);
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false);
  });
});

describe('applyInstall', () => {
  it('writes the scaffold, the manifest, base copies and the config', async () => {
    const plan = await planInstall(root, components);
    const result = await applyInstall(root, plan, options);

    expect(result.written).toHaveLength(7);
    expect(read('CLAUDE.md')).toContain('# my-project');
    expect(read('CLAUDE.md')).toContain('<!-- clonk:begin clonk -->');
    expect(read('CLAUDE.md')).toContain('Working agreements');
    expect(read('.gitignore')).toContain('# clonk:begin clonk');
    expect(read('.gitignore')).toContain('.claude/settings.local.json');
    const settings = JSON.parse(read('.claude/settings.json'));
    expect(settings.permissions.deny).toContain('Read(./.env)');
    expect(read('.claude/commands/review.md')).toContain('Review the changes');

    const manifest = await loadManifest(root);
    expect(manifest.status).toBe('ok');
    if (manifest.status !== 'ok') return;
    expect(Object.keys(manifest.manifest.files)).toHaveLength(7);
    const claude = manifest.manifest.files['CLAUDE.md'];
    expect(claude?.strategy).toBe('section');
    expect(claude?.hash).toBe(sha256(read('.clonk/base/CLAUDE.md')));
    expect(manifest.manifest.files['.claude/settings.json']?.strategy).toBe('json');
    expect(manifest.manifest.files['.claude/commands/review.md']?.strategy).toBe('file');

    expect((await loadProjectConfig(root)).status).toBe('ok');
    expect(await isInitialised(root)).toBe(true);
  });

  it('is idempotent: planning again afterwards finds nothing to do', async () => {
    await applyInstall(root, await planInstall(root, components), options);
    const again = await planInstall(root, components);
    expect(again.changes.map((c) => c.action)).toEqual(Array(7).fill('unchanged'));
  });

  it('takes a backup that can undo the whole init', async () => {
    const result = await applyInstall(root, await planInstall(root, components), options);
    const { backups } = await listBackups(root);
    expect(backups.map((b) => b.id)).toContain(result.backupId);
    expect(backups[0]?.files.filter((f) => !f.existed).length).toBeGreaterThan(0);
  });
});

describe('with files the user already has', () => {
  it('keeps the user text in CLAUDE.md and .gitignore and adds only the managed section', async () => {
    write('CLAUDE.md', '# Mine\n\nCustom notes.\n');
    write('.gitignore', 'node_modules/\n');
    await applyInstall(root, await planInstall(root, components), options);

    expect(
      read('CLAUDE.md').startsWith('# Mine\n\nCustom notes.\n\n<!-- clonk:begin clonk -->'),
    ).toBe(true);
    expect(read('.gitignore').startsWith('node_modules/\n\n# clonk:begin clonk')).toBe(true);
  });

  it('merges into an existing settings.json without losing anything, and reports kept values', async () => {
    write(
      '.claude/settings.json',
      JSON.stringify({
        model: 'opus',
        $schema: 'https://example.com/other-schema.json',
        permissions: { allow: ['Bash(make)'], deny: ['Read(./secrets/**)'] },
      }),
    );
    const plan = await planInstall(root, components);
    expect(change(plan, '.claude/settings.json').action).toBe('update');
    expect(change(plan, '.claude/settings.json').keptDifferences).toEqual(['$schema']);

    await applyInstall(root, plan, options);
    const settings = JSON.parse(read('.claude/settings.json'));
    expect(settings.model).toBe('opus');
    expect(settings.$schema).toBe('https://example.com/other-schema.json');
    expect(settings.permissions.allow).toEqual(
      expect.arrayContaining(['Bash(make)', 'Bash(git status)']),
    );
    expect(settings.permissions.deny).toEqual(
      expect.arrayContaining(['Read(./secrets/**)', 'Read(./.env)']),
    );
  });

  it('treats a settings.json that is not valid JSON as a conflict and never overwrites it silently', async () => {
    write('.claude/settings.json', '{ not json');
    const plan = await planInstall(root, components);
    expect(change(plan, '.claude/settings.json')).toMatchObject({
      action: 'conflict',
      reason: expect.stringContaining('not a JSON object'),
    });
    const result = await applyInstall(root, plan, options);
    expect(read('.claude/settings.json')).toBe('{ not json');
    expect(result.skipped).toContain('.claude/settings.json');
  });

  it('leaves a differing file alone unless told to overwrite, and backs it up when overwriting', async () => {
    write('.claude/commands/review.md', 'my own review command');
    const plan = await planInstall(root, components);
    expect(change(plan, '.claude/commands/review.md').action).toBe('conflict');

    const kept = await applyInstall(root, plan, options);
    expect(read('.claude/commands/review.md')).toBe('my own review command');
    expect(kept.skipped).toEqual(['.claude/commands/review.md']);
    const manifest = await loadManifest(root);
    if (manifest.status === 'ok') {
      expect(manifest.manifest.files['.claude/commands/review.md']).toBeUndefined();
    }
  });

  it('overwrites a conflict when agreed, after backing the old file up', async () => {
    write('.claude/commands/review.md', 'my own review command');
    const plan = await planInstall(root, components);
    const result = await applyInstall(root, plan, {
      ...options,
      overwrite: new Set(['.claude/commands/review.md']),
    });
    expect(read('.claude/commands/review.md')).toContain('Review the changes');
    const backup = readFileSync(
      join(root, '.clonk', 'backups', result.backupId, 'files', '.claude', 'commands', 'review.md'),
      'utf8',
    );
    expect(backup).toBe('my own review command');
  });

  it('adopts a file that already matches the template without rewriting it', async () => {
    const review = components.find((c) => c.id === 'command/review');
    write('.claude/commands/review.md', review?.files[0]?.content ?? '');
    const plan = await planInstall(root, components);
    expect(change(plan, '.claude/commands/review.md').action).toBe('unchanged');
    const result = await applyInstall(root, plan, options);
    expect(result.adopted).toContain('.claude/commands/review.md');
  });
});

describe('safety', () => {
  it('refuses to plan through a symlink that leaves the project', async () => {
    const outside = join(dir, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, join(root, '.claude'));
    await expect(planInstall(root, components)).rejects.toThrow(/outside the project/);
    expect(existsSync(join(outside, 'settings.json'))).toBe(false);
  });

  it.skipIf(isRoot)('rolls everything back when a write fails part-way', async () => {
    write('CLAUDE.md', '# Mine\n');
    mkdirSync(join(root, '.claude', 'commands'), { recursive: true });
    chmodSync(join(root, '.claude', 'commands'), 0o555); // review.md cannot be created

    const plan = await planInstall(root, components);
    const error = await applyInstall(root, plan, options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InstallError);
    expect((error as InstallError).rolledBack).toBe(true);

    expect(read('CLAUDE.md')).toBe('# Mine\n');
    expect(existsSync(join(root, '.claude', 'settings.json'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expect(existsSync(join(root, '.clonk', 'manifest.json'))).toBe(false);
    expect(await isInitialised(root)).toBe(false);
  });
});
