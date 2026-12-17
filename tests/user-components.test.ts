import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runUserInit } from '../src/commands/user.js';
import { listBackups, restoreBackup } from '../src/core/backup.js';
import { loadCatalog, type Catalog } from '../src/core/catalog.js';
import { FakePrompter } from './helpers/fake-prompter.js';

let root: string;
let catalog: Catalog;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-usercomp-'));
  catalog = await loadCatalog();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

type Settings = Record<string, any>;
const install = (ids: string[]) =>
  runUserInit({
    root,
    prompter: new FakePrompter([ids, true]),
    clonkVersion: '1.1.0',
    catalog,
  });
const settings = (): Settings =>
  JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as Settings;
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
    const [backup] = (await listBackups(root)).backups;
    await restoreBackup(root, backup!.id, { clonkVersion: '1.1.0' });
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
    const [backup] = (await listBackups(root)).backups;
    await restoreBackup(root, backup!.id, { clonkVersion: '1.1.0' });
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
    const [backup] = (await listBackups(root)).backups;
    await restoreBackup(root, backup!.id, { clonkVersion: '1.1.0' });
    expect(settings()).toEqual({ voice: { mode: 'hold' } });
  });
});
