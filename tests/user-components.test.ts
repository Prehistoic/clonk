import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectReport } from '../src/commands/doctor.js';
import { runUserInit } from '../src/commands/user.js';
import { listBackups, restoreBackup } from '../src/core/backup.js';
import { loadCatalog, type Catalog } from '../src/core/catalog.js';
import { mergeJsonAdditive, type Json } from '../src/core/merge.js';
import type { Exec } from '../src/core/toolchain.js';
import { FakePrompter } from './helpers/fake-prompter.js';

let root: string;
let catalog: Catalog;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-usercomp-'));
  catalog = await loadCatalog();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

type Settings = Record<string, unknown>;
const install = (ids: string[]) =>
  runUserInit({
    root,
    prompter: new FakePrompter([ids, true]),
    clonkVersion: '1.1.0',
    catalog,
  });
const settings = (): Settings =>
  JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as Settings;
async function revert(): Promise<void> {
  const backup = (await listBackups(root)).backups[0];
  if (backup === undefined) throw new Error('no backup was taken');
  await restoreBackup(root, backup.id, { clonkVersion: '1.1.0' });
}
const seed = (value: Settings) => writeFileSync(join(root, 'settings.json'), JSON.stringify(value));

describe('user/privacy', () => {
  it('sets the three environment variables in a fresh settings.json', async () => {
    expect(await install(['user/privacy'])).toBe(0);
    expect(settings()['env']).toEqual({
      DISABLE_TELEMETRY: '1',
      DISABLE_ERROR_REPORTING: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    });
  });

  it('keeps existing env keys and values', async () => {
    seed({ env: { FOO: 'bar', DISABLE_TELEMETRY: '0' } });
    expect(await install(['user/privacy'])).toBe(0);
    const env = settings()['env'] as Record<string, string>;
    expect(env['FOO']).toBe('bar');
    expect(env['DISABLE_TELEMETRY']).toBe('0');
    expect(env['DISABLE_ERROR_REPORTING']).toBe('1');
  });

  it('can be reverted from the backup', async () => {
    seed({ model: 'opus' });
    await install(['user/privacy']);
    await revert();
    expect(settings()).toEqual({ model: 'opus' });
  });
});

describe('user/attribution', () => {
  it('sets empty commit and pr attribution in a fresh settings.json', async () => {
    expect(await install(['user/attribution'])).toBe(0);
    expect(settings()['attribution']).toEqual({ commit: '', pr: '' });
  });

  it('keeps an existing attribution.commit', async () => {
    seed({ attribution: { commit: 'x' } });
    expect(await install(['user/attribution'])).toBe(0);
    expect(settings()['attribution']).toEqual({ commit: 'x', pr: '' });
  });

  it('can be reverted from the backup', async () => {
    await install(['user/attribution']);
    await revert();
    expect(existsSync(join(root, 'settings.json'))).toBe(false);
  });
});

describe('user/voice', () => {
  it('enables voice in tap mode in a fresh settings.json', async () => {
    expect(await install(['user/voice'])).toBe(0);
    expect(settings()['voice']).toEqual({ enabled: true, mode: 'tap' });
  });

  it('keeps an existing voice.mode', async () => {
    seed({ voice: { mode: 'hold' } });
    expect(await install(['user/voice'])).toBe(0);
    expect(settings()['voice']).toEqual({ enabled: true, mode: 'hold' });
  });

  it('can be reverted from the backup', async () => {
    seed({ voice: { mode: 'hold' } });
    await install(['user/voice']);
    await revert();
    expect(settings()).toEqual({ voice: { mode: 'hold' } });
  });
});

describe('doctor with a required command', () => {
  const NEEDS = `summary: Needs a tool
description: |
  Merges a setting.
whenToUse: Never.
tradeoffs: None.
requiredCommands:
  - sometool
presets: []
merge:
  settings.json:
    custom: true
`;
  let custom: Catalog;
  beforeEach(async () => {
    const dir = join(root, '_catalog');
    mkdirSync(join(dir, 'components', 'user', 'needs'), { recursive: true });
    writeFileSync(join(dir, 'components', 'user', 'needs', 'component.yaml'), NEEDS);
    custom = await loadCatalog(dir);
    mkdirSync(join(root, 'home'));
    await runUserInit({
      root: join(root, 'home'),
      prompter: new FakePrompter([['user/needs'], true]),
      clonkVersion: '1.1.0',
      catalog: custom,
    });
  });

  const exec = (present: boolean): Exec => {
    const calls: string[][] = [];
    const fn: Exec = (argv) => {
      calls.push([...argv]);
      return Promise.resolve({ code: present ? 0 : 1, output: '' });
    };
    return Object.assign(fn, { calls });
  };
  const run = async (e: Exec) =>
    (await collectReport(join(root, 'home'), custom, { exec: e, scope: 'user' })).checks;

  it('is ok when the command exists, asking the shell through exec', async () => {
    const e = exec(true);
    const checks = await run(e);
    expect(checks.find((c) => c.id === 'sometool')?.level).toBe('ok');
    expect((e as unknown as { calls: string[][] }).calls[0]).toEqual([
      'sh',
      '-c',
      'command -v "$1"',
      'sh',
      'sometool',
    ]);
  });

  it('fails when the command is missing and the settings are in place', async () => {
    expect((await run(exec(false))).find((c) => c.id === 'sometool')?.level).toBe('fail');
  });

  it('only warns when the component part of settings.json was removed', async () => {
    writeFileSync(join(root, 'home', 'settings.json'), '{}');
    expect((await run(exec(false))).find((c) => c.id === 'sometool')?.level).toBe('warn');
  });

  it('does not check commands in project scope', async () => {
    const { checks } = await collectReport(join(root, 'home'), custom, {
      exec: exec(false),
      scope: 'project',
    });
    expect(checks.some((c) => c.id === 'sometool')).toBe(false);
  });
});

describe('user/rtk', () => {
  const HOOK = { matcher: 'Bash', hooks: [{ type: 'command', command: 'rtk hook claude' }] };
  const hooksOf = () => (settings()['hooks'] as { PreToolUse: unknown[] }).PreToolUse;

  it('merges only the rtk hook into a fresh settings.json', async () => {
    expect(await install(['user/rtk'])).toBe(0);
    expect(settings()).toEqual({ hooks: { PreToolUse: [HOOK] } });
  });

  it('keeps existing hooks and does not duplicate its own', async () => {
    const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'my-hook' }] };
    seed({ hooks: { PreToolUse: [mine] } });
    expect(await install(['user/rtk'])).toBe(0);
    expect(hooksOf()).toEqual([mine, HOOK]);
  });

  it('is idempotent: merging the fragment into its own result changes nothing', () => {
    const fragment = catalog.get('user/rtk')?.merge['settings.json'] as Json;
    const once = mergeJsonAdditive({}, fragment).value as Json;
    expect(mergeJsonAdditive(once, fragment).value).toEqual(once);
    expect(once).toEqual({ hooks: { PreToolUse: [HOOK] } });
  });

  it('can be reverted from the backup', async () => {
    seed({ model: 'opus' });
    await install(['user/rtk']);
    await revert();
    expect(settings()).toEqual({ model: 'opus' });
  });

  it('is doctor-checked: ok with rtk, FAIL without it while the hook is installed', async () => {
    await install(['user/rtk']);
    const present: Exec = () => Promise.resolve({ code: 0, output: '/usr/bin/rtk' });
    const absent: Exec = () => Promise.resolve({ code: 1, output: '' });
    const level = async (e: Exec) =>
      (await collectReport(root, catalog, { exec: e, scope: 'user' })).checks.find(
        (c) => c.id === 'rtk',
      )?.level;
    expect(await level(present)).toBe('ok');
    expect(await level(absent)).toBe('fail');
  });
});
