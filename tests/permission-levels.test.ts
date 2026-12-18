import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectReport } from '../src/commands/doctor.js';
import { runUserInit, runUserPermissions } from '../src/commands/user.js';
import { listBackups, restoreBackup } from '../src/core/backup.js';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { sha256 } from '../src/core/hash.js';
import { loadManifest, saveManifest } from '../src/core/manifest.js';
import { templatesDir } from '../src/core/paths.js';
import {
  LEVEL_COMPONENTS,
  PERMISSION_LEVELS,
  type PermissionLevel,
  currentLevel,
} from '../src/core/permission-levels.js';
import type { Exec } from '../src/core/toolchain.js';
import { planUpgrade } from '../src/core/upgrade.js';
import { CANCEL } from '../src/ui/prompter.js';
import { FakePrompter } from './helpers/fake-prompter.js';

let root: string;
let catalog: Catalog;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-levels-'));
  catalog = await loadCatalog();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

interface Permissions {
  defaultMode?: string;
  allow?: string[];
  ask?: string[];
  deny?: string[];
}
interface Settings extends Record<string, unknown> {
  permissions: Permissions;
  autoMode?: {
    hard_deny?: string[];
    environment?: string[];
    soft_deny?: string[];
    allow?: string[];
  };
}
const templateOf = (level: PermissionLevel): Settings =>
  catalog.get(LEVEL_COMPONENTS[level])?.merge['settings.json'] as unknown as Settings;
const settings = (): Settings =>
  JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as Settings;
const write = (value: unknown) => writeFileSync(join(root, 'settings.json'), JSON.stringify(value));
const init = (level: PermissionLevel, extra: string[] = []) =>
  runUserInit({
    root,
    prompter: new FakePrompter([['user/permissions', ...extra], level, true]),
    clonkVersion: '1.2.0',
    catalog,
  });
const switchTo = (level: string, answers: unknown[] = [true]) =>
  runUserPermissions({
    root,
    level,
    prompter: new FakePrompter(answers),
    clonkVersion: '1.2.0',
    catalog,
  });
const exec: Exec = () => Promise.resolve({ code: 0, output: '' });

describe('the two levels', () => {
  it('there are exactly two, exclusive of each other, and the old component is gone', () => {
    expect(PERMISSION_LEVELS).toEqual(['relaxed', 'strict']);
    expect(catalog.get('user/permissions')).toBeUndefined();
    expect(catalog.get(LEVEL_COMPONENTS.relaxed)?.exclusiveWith).toEqual([LEVEL_COMPONENTS.strict]);
    expect(catalog.get(LEVEL_COMPONENTS.strict)?.exclusiveWith).toEqual([LEVEL_COMPONENTS.relaxed]);
  });

  it('relaxed: auto mode, only sudo and merging pull requests ask, no allow list', () => {
    const { permissions } = templateOf('relaxed');
    expect(permissions.defaultMode).toBe('auto');
    expect(permissions.allow).toBeUndefined();
    expect(permissions.ask).toEqual([
      'Bash(sudo *)',
      'Bash(gh pr merge *)',
      'Bash(glab mr merge *)',
    ]);
  });

  it('strict: default mode untouched, only destructive actions ask, rm -rf and sudo denied', () => {
    const { permissions } = templateOf('strict');
    expect(permissions.defaultMode).toBeUndefined();
    expect(permissions.allow).toBeUndefined();
    expect(permissions.ask).toEqual([
      'Bash(git push *)',
      'Bash(git reset *)',
      'Bash(git clean *)',
      'WebFetch',
      'Bash(gh pr merge *)',
      'Bash(glab mr merge *)',
    ]);
    expect(permissions.deny).toEqual(
      expect.arrayContaining(['Bash(rm -rf *)', 'Bash(rm -fr *)', 'Bash(sudo *)']),
    );
    expect(permissions.ask?.some((r) => r.includes('commit'))).toBe(false);
    expect(permissions.deny?.filter((r) => permissions.ask?.includes(r))).toEqual([]);
  });

  it('both deny force pushes and secrets and tell the classifier, keeping its defaults', () => {
    const relaxed = templateOf('relaxed');
    const strict = templateOf('strict');
    for (const level of [relaxed, strict]) {
      for (const list of ['environment', 'hard_deny', 'soft_deny', 'allow'] as const) {
        expect(level.autoMode?.[list]?.[0]).toBe('$defaults');
      }
    }
    expect(relaxed.autoMode?.hard_deny).toHaveLength(3);
    expect(strict.autoMode?.hard_deny?.slice(0, 3)).toEqual(relaxed.autoMode?.hard_deny);
    expect(strict.autoMode?.hard_deny).toHaveLength(4);
    expect(strict.autoMode?.soft_deny).not.toEqual(relaxed.autoMode?.soft_deny);
    for (const level of [relaxed, strict]) {
      expect(level.permissions.deny).toEqual(
        expect.arrayContaining([
          'Bash(git push --force*)',
          'Bash(git push -f*)',
          'Bash(git push * +*)',
          'Read(**/.env)',
          'Edit(**/.env)',
          'Read(~/.ssh/**)',
          'Read(~/.aws/**)',
          'Read(~/.gnupg/**)',
          'Read(**/.npmrc)',
        ]),
      );
    }
    const extra = (strict.permissions.deny ?? []).filter(
      (r) => !(relaxed.permissions.deny ?? []).includes(r),
    );
    expect(extra.every((r) => r.startsWith('Bash(rm ') || r === 'Bash(sudo *)')).toBe(true);
  });
});

describe('clonk user init', () => {
  it('offers only relaxed and strict, defaulting to relaxed', async () => {
    let seen: { initial: string; choices: { value: string }[] } | undefined;
    const prompter = new FakePrompter([
      ['user/permissions'],
      (o: { initial: string; choices: { value: string }[] }) => {
        seen = o;
        return CANCEL;
      },
    ]);
    expect(await runUserInit({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(130);
    expect(seen?.initial).toBe('relaxed');
    expect(seen?.choices.map((c) => c.value)).toEqual(['relaxed', 'strict']);
  });

  it('does not ask when permissions are not picked', async () => {
    const prompter = new FakePrompter([['user/preferences'], true]);
    expect(await runUserInit({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(0);
    expect(prompter.remaining).toBe(0);
  });

  it.each(PERMISSION_LEVELS)(
    'installs the %s level, autoMode included, and records it',
    async (level) => {
      expect(await init(level)).toBe(0);
      expect(settings().permissions).toEqual(templateOf(level).permissions);
      expect(settings().autoMode).toEqual(templateOf(level).autoMode);
      expect(await currentLevel(root)).toBe(level);
    },
  );

  it('keeps your own autoMode entries and adds $defaults only once', async () => {
    write({ autoMode: { environment: ['Org: acme'], hard_deny: ['$defaults', 'Mine'] } });
    expect(await init('relaxed')).toBe(0);
    const { autoMode } = settings();
    expect(autoMode?.environment).toContain('Org: acme');
    expect(autoMode?.environment?.filter((e) => e === '$defaults')).toHaveLength(1);
    expect(autoMode?.hard_deny?.filter((e) => e === '$defaults')).toHaveLength(1);
    expect(autoMode?.hard_deny).toContain('Mine');
    expect(autoMode?.hard_deny).toHaveLength(4);
  });
});

describe('clonk user permissions', () => {
  it('switches level, keeping your own entries and settings, and swaps autoMode-neutral rules', async () => {
    await init('relaxed', ['user/privacy']);
    const mine = settings();
    mine.permissions.allow = ['Bash(make *)'];
    mine['model'] = 'opus';
    mine.autoMode = { ...mine.autoMode, environment: ['Org: acme'] };
    write(mine);

    expect(await switchTo('strict')).toBe(0);
    const strict = settings();
    expect(strict.permissions.defaultMode).toBeUndefined();
    expect(strict.permissions.ask).toEqual(templateOf('strict').permissions.ask);
    expect(strict.permissions.deny).toContain('Bash(sudo *)');
    expect(strict.permissions.allow).toEqual(['Bash(make *)']);
    expect(strict['model']).toBe('opus');
    expect(strict['env']).toBeDefined();
    expect(strict.autoMode?.environment).toEqual([
      'Org: acme',
      ...(templateOf('strict').autoMode?.environment ?? []).slice(1), // $defaults was removed by the user
    ]);
    expect(strict.autoMode?.hard_deny).toEqual(templateOf('strict').autoMode?.hard_deny);
    expect(await currentLevel(root)).toBe('strict');

    expect(await switchTo('relaxed')).toBe(0);
    const relaxed = settings();
    expect(relaxed.permissions.defaultMode).toBe('auto');
    expect(relaxed.permissions.ask).toEqual([
      'Bash(sudo *)',
      'Bash(gh pr merge *)',
      'Bash(glab mr merge *)',
    ]);
    expect(relaxed.permissions.deny).not.toContain('Bash(sudo *)');
    expect(relaxed.permissions.deny).not.toContain('Bash(rm -rf *)');
    expect(relaxed.permissions.allow).toEqual(['Bash(make *)']);
    expect(relaxed.autoMode?.hard_deny).toHaveLength(3);
  });

  it('keeps a value you changed', async () => {
    await init('relaxed');
    const edited = settings();
    edited.permissions.defaultMode = 'plan';
    write(edited);
    expect(await switchTo('strict')).toBe(0);
    expect(settings().permissions.defaultMode).toBe('plan');
  });

  it('backs up first, and restoring brings the old level back', async () => {
    await init('relaxed');
    const before = readFileSync(join(root, 'settings.json'), 'utf8');
    expect(await switchTo('strict')).toBe(0);
    const backup = (await listBackups(root)).backups[0];
    expect(backup?.label).toContain('relaxed to strict');
    await restoreBackup(root, backup?.id ?? '', { clonkVersion: '1.2.0' });
    expect(readFileSync(join(root, 'settings.json'), 'utf8')).toBe(before);
    expect(await currentLevel(root)).toBe('relaxed');
  });

  it('without an argument shows the level and asks which to switch to', async () => {
    await init('relaxed');
    const prompter = new FakePrompter([
      (o: { initial: string }) => (o.initial === 'relaxed' ? 'strict' : CANCEL),
      true,
    ]);
    expect(await runUserPermissions({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(0);
    expect(prompter.shown('info').join()).toContain('relaxed');
    expect(await currentLevel(root)).toBe('strict');
  });

  it('writes nothing when cancelled or declined', async () => {
    await init('relaxed');
    const before = readFileSync(join(root, 'settings.json'), 'utf8');
    expect(await switchTo('strict', [false])).toBe(130);
    expect(await switchTo('strict', [CANCEL])).toBe(130);
    expect(readFileSync(join(root, 'settings.json'), 'utf8')).toBe(before);
  });

  it('says so when the level is already chosen', async () => {
    await init('strict');
    const prompter = new FakePrompter([]);
    const args = { root, level: 'strict', prompter, clonkVersion: '1.2.0', catalog };
    expect(await runUserPermissions(args)).toBe(0);
    expect(prompter.shown('outro').join()).toContain('Already on the strict level');
  });

  it('rejects an unknown level (including the removed standard) and a folder without permissions', async () => {
    await init('strict');
    const unknown = new FakePrompter([]);
    const args = { root, level: 'standard', prompter: unknown, clonkVersion: '1', catalog };
    expect(await runUserPermissions(args)).toBe(1);
    expect(unknown.shown('error').join()).toContain('relaxed, strict');

    const empty = mkdtempSync(join(tmpdir(), 'clonk-levels-empty-'));
    const none = new FakePrompter([]);
    const code = await runUserPermissions({
      root: empty,
      level: 'strict',
      prompter: none,
      clonkVersion: '1',
      catalog,
    });
    expect(code).toBe(1);
    expect(none.shown('error').join()).toContain('no permissions installed');
    rmSync(empty, { recursive: true, force: true });
  });

  it('is shown by user doctor', async () => {
    await init('strict');
    const report = await collectReport(root, catalog, {
      scope: 'user',
      exec,
      clonkVersion: '1.2.0',
    });
    expect(report.checks.map((c) => c.title)).toContain('permission level: strict');
  });
});

describe('an install from 1.1.0, which lists user/permissions', () => {
  const OLD = {
    $schema: 'https://json.schemastore.org/claude-code-settings.json',
    permissions: {
      allow: ['Bash(git status)', 'Bash(git diff *)'],
      ask: ['Bash(git push *)', 'Bash(sudo *)'],
      deny: ['Read(**/.env)', 'Read(~/.ssh/**)'],
    },
  };
  async function legacyInstall(): Promise<string> {
    expect(await init('relaxed')).toBe(0);
    const artifact = `${JSON.stringify(OLD, null, 2)}\n`;
    const mine = {
      ...OLD,
      permissions: { ...OLD.permissions, allow: [...OLD.permissions.allow, 'Bash(make *)'] },
    };
    write(mine);
    writeFileSync(join(root, '.clonk/base/settings.json'), artifact);
    const loaded = await loadManifest(root);
    if (loaded.status !== 'ok') throw new Error('no manifest');
    loaded.manifest.files['settings.json'] = {
      hash: sha256(artifact),
      strategy: 'json',
      components: ['user/permissions'],
      templateVersion: '1.1.0',
    };
    await saveManifest(root, loaded.manifest);
    return artifact;
  }

  it('has no level; doctor warns and says what to run', async () => {
    await legacyInstall();
    expect(await currentLevel(root)).toBeNull();
    const report = await collectReport(root, catalog, {
      scope: 'user',
      exec,
      clonkVersion: '1.2.0',
    });
    const check = report.checks.find((c) => c.id === 'permission-level');
    expect(check?.level).toBe('warn');
    expect(check?.fix).toContain('clonk user permissions relaxed');
  });

  it('upgrade leaves it alone without failing, and keeps the backups', async () => {
    await legacyInstall();
    const before = (await listBackups(root)).backups.length;
    const result = await planUpgrade(root, catalog);
    expect(result.status).toBe('ok');
    expect(result.status === 'ok' && result.plan.items.map((i) => i.path)).not.toContain(
      'settings.json',
    );
    expect((await listBackups(root)).backups).toHaveLength(before);
  });

  it('permissions <level> replaces the old rules, keeps yours, and takes a backup', async () => {
    await legacyInstall();
    expect(await switchTo('strict')).toBe(0);
    const now = settings();
    expect(now.permissions.allow).toEqual(['Bash(make *)']);
    expect(now.permissions.ask).toEqual(templateOf('strict').permissions.ask);
    expect(now.permissions.deny).toContain('Bash(rm -rf *)');
    expect(await currentLevel(root)).toBe('strict');
    expect((await listBackups(root)).backups[0]?.label).toContain('to strict');
  });

  it('permissions with no argument explains and offers the two levels', async () => {
    await legacyInstall();
    const prompter = new FakePrompter([
      (o: { choices: { value: string }[] }) => (o.choices.length === 2 ? 'relaxed' : CANCEL),
      true,
    ]);
    expect(await runUserPermissions({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(0);
    expect(prompter.shown('info').join()).toContain('older clonk');
    expect(await currentLevel(root)).toBe('relaxed');
  });
});

describe('upgrades keep the chosen level', () => {
  async function changedCatalog(level: PermissionLevel): Promise<Catalog> {
    const copy = mkdtempSync(join(tmpdir(), 'clonk-levels-templates-'));
    cpSync(templatesDir(), copy, { recursive: true });
    const name = LEVEL_COMPONENTS[level].split('/')[1] ?? '';
    const file = join(copy, 'components', 'user', name, 'component.yaml');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('      ask:\n', '      ask:\n        - Bash(git tag *)\n'),
    );
    return loadCatalog(copy);
  }

  it.each(PERMISSION_LEVELS)(
    'a template change in the other level does not touch a %s install',
    async (level) => {
      await init(level);
      const other = PERMISSION_LEVELS.find((l) => l !== level) ?? 'relaxed';
      const result = await planUpgrade(root, await changedCatalog(other));
      expect(result.status === 'ok' && result.plan.items).toEqual([]);
    },
  );

  it('a template change in the chosen level is applied to it only', async () => {
    await init('strict');
    const result = await planUpgrade(root, await changedCatalog('strict'));
    expect(result.status === 'ok' && result.plan.items.map((i) => i.action)).toEqual(['update']);
    expect(await currentLevel(root)).toBe('strict');
  });
});
