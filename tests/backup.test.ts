import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup, listBackups, restoreBackup } from '../src/core/backup.js';
import { backupsDir } from '../src/core/paths.js';

let dir: string;
let root: string;
const options = { clonkVersion: '0.3.0' };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-backup-'));
  root = join(dir, 'project');
  mkdirSync(join(root, '.claude', 'hooks'), { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function put(path: string, content: string, mode = 0o644): void {
  const full = join(root, path);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
  chmodSync(full, mode);
}

const read = (path: string) => readFileSync(join(root, path), 'utf8');
const mode = (path: string) => statSync(join(root, path)).mode & 0o777;

describe('createBackup and restoreBackup', () => {
  it('restores edited and deleted files, and removes files that did not exist', async () => {
    put('CLAUDE.md', 'original');
    put('.claude/hooks/format.sh', '#!/bin/sh\n', 0o755);
    const backup = await createBackup(
      root,
      ['CLAUDE.md', '.claude/hooks/format.sh', '.claude/settings.json'],
      { ...options, label: 'upgrade' },
    );

    // the operation edits one file, deletes one, and creates one
    put('CLAUDE.md', 'changed');
    rmSync(join(root, '.claude/hooks/format.sh'));
    put('.claude/settings.json', '{}');

    const result = await restoreBackup(root, backup.id, options);
    expect(read('CLAUDE.md')).toBe('original');
    expect(read('.claude/hooks/format.sh')).toBe('#!/bin/sh\n');
    expect(mode('.claude/hooks/format.sh')).toBe(0o755);
    expect(existsSync(join(root, '.claude/settings.json'))).toBe(false);
    expect(result.restored.sort()).toEqual(['.claude/hooks/format.sh', 'CLAUDE.md']);
    expect(result.removed).toEqual(['.claude/settings.json']);
  });

  it('takes a safety backup so a restore can be undone', async () => {
    put('CLAUDE.md', 'v1');
    const first = await createBackup(root, ['CLAUDE.md'], { ...options, label: 'first' });
    put('CLAUDE.md', 'v2');

    const result = await restoreBackup(root, first.id, options);
    expect(read('CLAUDE.md')).toBe('v1');
    expect(result.safetyBackupId).not.toBeNull();

    await restoreBackup(root, result.safetyBackupId as string, { ...options, safetyBackup: false });
    expect(read('CLAUDE.md')).toBe('v2');
  });

  it('gives two backups in the same millisecond different ids', async () => {
    put('a.md', 'a');
    const now = () => new Date('2026-12-16T20:00:00.000Z');
    const one = await createBackup(root, ['a.md'], { ...options, label: 'x', now });
    const two = await createBackup(root, ['a.md'], { ...options, label: 'x', now });
    expect(one.id).not.toBe(two.id);
  });

  it('ignores duplicate paths', async () => {
    put('a.md', 'a');
    const meta = await createBackup(root, ['a.md', 'a.md'], { ...options, label: 'x' });
    expect(meta.files).toHaveLength(1);
  });

  it('refuses to back up a directory, and leaves no half-made backup', async () => {
    mkdirSync(join(root, 'adir'));
    await expect(createBackup(root, ['adir'], { ...options, label: 'x' })).rejects.toThrow(
      /not a regular file/,
    );
    expect((await listBackups(root)).backups).toEqual([]);
  });

  it('refuses a path that escapes the project', async () => {
    await expect(createBackup(root, ['../outside'], { ...options, label: 'x' })).rejects.toThrow(
      /unsafe path/,
    );
  });

  it('refuses to follow a symlinked directory out of the project', async () => {
    const outside = join(dir, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'secret.txt'), 'secret');
    symlinkSync(outside, join(root, 'link'));
    await expect(
      createBackup(root, ['link/secret.txt'], { ...options, label: 'x' }),
    ).rejects.toThrow(/outside the project/);
  });
});

describe('listBackups', () => {
  it('returns nothing when there is no backups directory', async () => {
    expect(await listBackups(root)).toEqual({ backups: [], invalid: [] });
  });

  it('lists newest first', async () => {
    put('a.md', 'a');
    const early = await createBackup(root, ['a.md'], {
      ...options,
      label: 'early',
      now: () => new Date('2026-12-16T10:00:00.000Z'),
    });
    const late = await createBackup(root, ['a.md'], {
      ...options,
      label: 'late',
      now: () => new Date('2026-12-16T11:00:00.000Z'),
    });
    expect((await listBackups(root)).backups.map((b) => b.id)).toEqual([late.id, early.id]);
  });

  it('reports a damaged backup instead of hiding it', async () => {
    put('a.md', 'a');
    const good = await createBackup(root, ['a.md'], { ...options, label: 'good' });
    mkdirSync(join(backupsDir(root), '20260101T000000000Z'));
    const listing = await listBackups(root);
    expect(listing.backups.map((b) => b.id)).toEqual([good.id]);
    expect(listing.invalid.map((i) => i.id)).toEqual(['20260101T000000000Z']);
  });

  it('ignores unrelated entries such as the manifest copy', async () => {
    mkdirSync(backupsDir(root), { recursive: true });
    writeFileSync(join(backupsDir(root), 'manifest.previous.json'), '{}');
    expect(await listBackups(root)).toEqual({ backups: [], invalid: [] });
  });
});

describe('restoreBackup security', () => {
  it('rejects a backup id that is not a plain id', async () => {
    await expect(restoreBackup(root, '../../etc', options)).rejects.toThrow(/invalid backup id/);
  });

  it('rejects tampered metadata that points outside the project, before touching anything', async () => {
    put('a.md', 'a');
    const meta = await createBackup(root, ['a.md'], { ...options, label: 'x' });
    const metaFile = join(backupsDir(root), meta.id, 'meta.json');
    const tampered = JSON.parse(readFileSync(metaFile, 'utf8'));
    tampered.files.push({ path: '../escaped.txt', existed: false });
    writeFileSync(metaFile, JSON.stringify(tampered));

    put('a.md', 'changed');
    await expect(restoreBackup(root, meta.id, options)).rejects.toThrow(/unsafe path/);
    expect(read('a.md')).toBe('changed'); // nothing was restored
  });

  it('rejects metadata whose id does not match its directory', async () => {
    put('a.md', 'a');
    const one = await createBackup(root, ['a.md'], {
      ...options,
      label: 'x',
      now: () => new Date('2026-12-16T10:00:00.000Z'),
    });
    const two = await createBackup(root, ['a.md'], {
      ...options,
      label: 'x',
      now: () => new Date('2026-12-16T11:00:00.000Z'),
    });
    writeFileSync(
      join(backupsDir(root), two.id, 'meta.json'),
      readFileSync(join(backupsDir(root), one.id, 'meta.json')),
    );
    await expect(restoreBackup(root, two.id, options)).rejects.toThrow(/does not match/);
  });
});
