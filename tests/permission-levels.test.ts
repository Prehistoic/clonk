import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectReport } from '../src/commands/doctor.js';
import { runUserInit, runUserPermissions } from '../src/commands/user.js';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import {
  LEVEL_COMPONENTS,
  PERMISSION_LEVELS,
  type PermissionLevel,
  currentLevel,
} from '../src/core/permission-levels.js';
import { templatesDir } from '../src/core/paths.js';
import { planUpgrade } from '../src/core/upgrade.js';
import type { Exec } from '../src/core/toolchain.js';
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
  disableBypassPermissionsMode?: string;
  allow?: string[];
  ask?: string[];
  deny?: string[];
}
const permissionsOf = (level: PermissionLevel): Permissions =>
  (
    catalog.get(LEVEL_COMPONENTS[level])?.merge['settings.json'] as unknown as {
      permissions: Permissions;
    }
  ).permissions;
const settings = (): { permissions: Permissions } & Record<string, unknown> =>
  JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as never;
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

describe('the three levels', () => {
  it('standard is exactly what clonk has always installed', () => {
    expect(permissionsOf('standard')).toEqual({
      allow: [
        'Bash(git status)',
        'Bash(git diff *)',
        'Bash(git log *)',
        'Bash(git show *)',
        'Bash(git blame *)',
      ],
      ask: [
        'Bash(git push *)',
        'Bash(git reset *)',
        'Bash(git clean *)',
        'Bash(rm -rf *)',
        'Bash(sudo *)',
      ],
      deny: expect.arrayContaining(['Read(~/.ssh/**)', 'Read(**/.env)']) as string[],
    });
    expect(permissionsOf('standard').deny).toHaveLength(18);
  });

  it('every level denies at least what standard denies; relaxed and strict also every force push', () => {
    for (const level of PERMISSION_LEVELS) {
      const { deny } = permissionsOf(level);
      for (const rule of permissionsOf('standard').deny ?? []) expect(deny).toContain(rule);
      if (level === 'standard') continue;
      expect(deny).toContain('Bash(git push --force*)');
      expect(deny).toContain('Bash(git push -f*)');
    }
  });

  it('relaxed allows nothing that touches secrets, push or deletion', () => {
    const { allow = [], ask = [] } = permissionsOf('relaxed');
    const risky = /\.env|\.ssh|\.aws|\.gnupg|credential|secret|\.pem|\.key|push|rm |sudo|cat |grep/;
    expect(allow.filter((rule) => risky.test(rule))).toEqual([]);
    expect(ask).toEqual(permissionsOf('standard').ask);
    expect(permissionsOf('relaxed').defaultMode).toBe('acceptEdits');
  });

  it('strict asks more than standard and cannot be switched to bypass mode', () => {
    const strict = permissionsOf('strict');
    for (const rule of permissionsOf('standard').ask ?? []) expect(strict.ask).toContain(rule);
    expect(strict.ask?.length).toBeGreaterThan(permissionsOf('standard').ask?.length ?? 0);
    expect(strict.allow).toEqual(permissionsOf('standard').allow);
    expect(strict.disableBypassPermissionsMode).toBe('disable');
  });

  it('the level components exclude each other', () => {
    for (const level of PERMISSION_LEVELS) {
      const others = PERMISSION_LEVELS.filter((l) => l !== level).map((l) => LEVEL_COMPONENTS[l]);
      expect(catalog.get(LEVEL_COMPONENTS[level])?.exclusiveWith.sort()).toEqual(others.sort());
    }
  });
});

describe('clonk user init', () => {
  it('asks for the level, defaulting to standard, and offers the three', async () => {
    let seen: { initial: string; choices: { value: string }[] } | undefined;
    const prompter = new FakePrompter([
      ['user/permissions'],
      (o: { initial: string; choices: { value: string }[] }) => {
        seen = o;
        return CANCEL;
      },
    ]);
    expect(await runUserInit({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(130);
    expect(seen?.initial).toBe('standard');
    expect(seen?.choices.map((c) => c.value)).toEqual(['relaxed', 'standard', 'strict']);
  });

  it('does not ask when permissions are not picked', async () => {
    const prompter = new FakePrompter([['user/preferences'], true]);
    expect(await runUserInit({ root, prompter, clonkVersion: '1.2.0', catalog })).toBe(0);
    expect(prompter.remaining).toBe(0);
  });

  it.each(PERMISSION_LEVELS)('installs the %s level and records it', async (level) => {
    expect(await init(level)).toBe(0);
    expect(settings().permissions).toEqual(permissionsOf(level));
    expect(await currentLevel(root)).toBe(level);
  });
});

describe('clonk user permissions', () => {
  it('switches level, keeping your own entries and other settings', async () => {
    await init('standard', ['user/privacy']);
    const mine = { ...settings() };
    mine.permissions = {
      ...mine.permissions,
      allow: [...(mine.permissions.allow ?? []), 'Bash(make *)'],
    };
    mine['model'] = 'opus';
    writeFileSync(join(root, 'settings.json'), JSON.stringify(mine));

    expect(await switchTo('strict')).toBe(0);
    const strict = settings();
    expect(strict.permissions.ask).toEqual(permissionsOf('strict').ask);
    expect(strict.permissions.allow).toContain('Bash(make *)');
    expect(strict.permissions.disableBypassPermissionsMode).toBe('disable');
    expect(strict['model']).toBe('opus');
    expect(strict['env']).toBeDefined();
    expect(await currentLevel(root)).toBe('strict');

    expect(await switchTo('relaxed')).toBe(0);
    const relaxed = settings();
    expect(relaxed.permissions.disableBypassPermissionsMode).toBeUndefined();
    expect(relaxed.permissions.deny).not.toContain('Read(**/.env*)');
    expect(relaxed.permissions.defaultMode).toBe('acceptEdits');
    expect(relaxed.permissions.allow).toContain('Bash(make *)');
    expect(relaxed['model']).toBe('opus');

    expect(await switchTo('standard')).toBe(0);
    const { allow, ask, deny } = settings().permissions;
    expect(allow).toEqual([...(permissionsOf('standard').allow ?? []), 'Bash(make *)']);
    expect(ask).toEqual(permissionsOf('standard').ask);
    expect(deny).not.toContain('Bash(git push --force*)');
    expect(settings().permissions.defaultMode).toBeUndefined();
  });

  it('keeps a rule you removed from the old level removed, and your changed scalars', async () => {
    await init('relaxed');
    const edited = settings();
    edited.permissions.defaultMode = 'plan';
    edited.permissions.allow = (edited.permissions.allow ?? []).filter((r) => r !== 'Bash(ls *)');
    writeFileSync(join(root, 'settings.json'), JSON.stringify(edited));
    expect(await switchTo('standard')).toBe(0);
    expect(settings().permissions.defaultMode).toBe('plan');
    expect(settings().permissions.allow).not.toContain('Bash(ls *)');
  });

  it('backs up first, and restoring brings the old level back', async () => {
    await init('standard');
    const before = readFileSync(join(root, 'settings.json'), 'utf8');
    expect(await switchTo('strict')).toBe(0);
    const { listBackups, restoreBackup } = await import('../src/core/backup.js');
    const backup = (await listBackups(root)).backups[0];
    expect(backup?.label).toContain('standard to strict');
    await restoreBackup(root, backup?.id ?? '', { clonkVersion: '1.2.0' });
    expect(readFileSync(join(root, 'settings.json'), 'utf8')).toBe(before);
    expect(await currentLevel(root)).toBe('standard');
  });

  it('without an argument shows the level and asks which to switch to', async () => {
    await init('standard');
    const prompter = new FakePrompter([
      (o: { initial: string }) => (o.initial === 'standard' ? 'strict' : CANCEL),
      true,
    ]);
    const code = await runUserPermissions({ root, prompter, clonkVersion: '1.2.0', catalog });
    expect(code).toBe(0);
    expect(prompter.shown('info').join()).toContain('standard');
    expect(await currentLevel(root)).toBe('strict');
  });

  it('writes nothing when cancelled or declined', async () => {
    await init('standard');
    const before = readFileSync(join(root, 'settings.json'), 'utf8');
    expect(await switchTo('strict', [false])).toBe(130);
    expect(await switchTo('strict', [CANCEL])).toBe(130);
    expect(readFileSync(join(root, 'settings.json'), 'utf8')).toBe(before);
  });

  it('says so when the level is already chosen', async () => {
    await init('strict');
    const prompter = new FakePrompter([]);
    const code = await runUserPermissions({
      root,
      level: 'strict',
      prompter,
      clonkVersion: '1.2.0',
      catalog,
    });
    expect(code).toBe(0);
    expect(prompter.shown('outro').join()).toContain('Already on the strict level');
  });

  it('rejects an unknown level and a folder without permissions', async () => {
    await init('standard');
    const unknown = new FakePrompter([]);
    expect(
      await runUserPermissions({
        root,
        level: 'lax',
        prompter: unknown,
        clonkVersion: '1',
        catalog,
      }),
    ).toBe(1);
    expect(unknown.shown('error').join()).toContain('relaxed, standard, strict');

    const empty = mkdtempSync(join(tmpdir(), 'clonk-levels-empty-'));
    const none = new FakePrompter([]);
    expect(
      await runUserPermissions({
        root: empty,
        level: 'strict',
        prompter: none,
        clonkVersion: '1',
        catalog,
      }),
    ).toBe(1);
    expect(none.shown('error').join()).toContain('no permissions installed');
    rmSync(empty, { recursive: true, force: true });
  });

  it('is shown by user doctor', async () => {
    await init('strict');
    const exec: Exec = () => Promise.resolve({ code: 0, output: '' });
    const report = await collectReport(root, catalog, {
      scope: 'user',
      exec,
      clonkVersion: '1.2.0',
    });
    expect(report.checks.map((c) => c.title)).toContain('permission level: strict');
  });
});

describe('upgrades keep the chosen level', () => {
  async function changedCatalog(level: PermissionLevel): Promise<Catalog> {
    const copy = mkdtempSync(join(tmpdir(), 'clonk-levels-templates-'));
    cpSync(templatesDir(), copy, { recursive: true });
    const file = join(
      copy,
      'components',
      'user',
      LEVEL_COMPONENTS[level].split('/')[1] ?? '',
      'component.yaml',
    );
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        '      allow:\n',
        '      allow:\n        - Bash(git tag *)\n',
      ),
    );
    expect(readdirSync(copy)).toContain('components');
    return loadCatalog(copy);
  }

  it.each(PERMISSION_LEVELS)(
    'a template change in another level does not touch a %s install',
    async (level) => {
      await init(level);
      for (const other of PERMISSION_LEVELS.filter((l) => l !== level)) {
        const changed = await changedCatalog(other);
        const result = await planUpgrade(root, changed);
        expect(result.status === 'ok' && result.plan.items).toEqual([]);
      }
    },
  );

  it('a template change in the chosen level is applied to it only', async () => {
    await init('strict');
    const result = await planUpgrade(root, await changedCatalog('strict'));
    expect(result.status === 'ok' && result.plan.items.map((i) => i.action)).toEqual(['update']);
    expect(await currentLevel(root)).toBe('strict');
  });
});
