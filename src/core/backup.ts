import { chmod, copyFile, lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { atomicWrite } from './fs-util.js';
import { backupsDir } from './paths.js';
import { assertSafeRelativePath, resolveInsideReal } from './safe-path.js';

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupFile {
  path: string;
  /** False when the file did not exist at backup time, so restoring removes it again. */
  existed: boolean;
  mode?: number;
}

export interface BackupMeta {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  label: string;
  clonkVersion: string;
  files: BackupFile[];
}

export interface CreateBackupOptions {
  label: string;
  clonkVersion: string;
  now?: () => Date;
}

const BACKUP_ID = /^\d{8}T\d{9}Z(-\d+)?$/;

function assertBackupId(id: string): void {
  if (!BACKUP_ID.test(id)) throw new Error(`invalid backup id '${id}'`);
}

function formatId(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace('.', '');
}

function backupPath(projectRoot: string, id: string): string {
  assertBackupId(id);
  return join(backupsDir(projectRoot), id);
}

/** Claims a unique backup directory. mkdir without `recursive` is atomic, so two runs cannot collide. */
async function claimDirectory(
  projectRoot: string,
  date: Date,
): Promise<{ id: string; dir: string }> {
  await mkdir(backupsDir(projectRoot), { recursive: true });
  const base = formatId(date);
  for (let attempt = 0; attempt < 1000; attempt++) {
    const id = attempt === 0 ? base : `${base}-${attempt}`;
    const dir = join(backupsDir(projectRoot), id);
    try {
      await mkdir(dir);
      return { id, dir };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error('could not allocate a backup directory');
}

/**
 * Snapshots the given project files before clonk changes them. Files that do not exist yet are
 * recorded as such, so a restore also removes whatever the operation created.
 */
export async function createBackup(
  projectRoot: string,
  paths: readonly string[],
  options: CreateBackupOptions,
): Promise<BackupMeta> {
  const date = (options.now ?? (() => new Date()))();
  const files: BackupFile[] = [];
  const unique = [...new Set(paths)];

  // Validate everything before creating anything on disk.
  const sources = new Map<string, string>();
  for (const path of unique) {
    assertSafeRelativePath(path);
    const source = await resolveInsideReal(projectRoot, path);
    sources.set(path, source);
    const info = await lstat(source).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (info !== null && !info.isFile()) {
      throw new Error(`cannot back up '${path}': it is not a regular file`);
    }
    files.push(
      info === null ? { path, existed: false } : { path, existed: true, mode: info.mode & 0o777 },
    );
  }

  const { id, dir } = await claimDirectory(projectRoot, date);
  try {
    for (const file of files) {
      if (!file.existed) continue;
      const target = join(dir, 'files', ...file.path.split('/'));
      await mkdir(dirname(target), { recursive: true });
      await copyFile(sources.get(file.path) as string, target);
    }
    const meta: BackupMeta = {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      id,
      createdAt: date.toISOString(),
      label: options.label,
      clonkVersion: options.clonkVersion,
      files,
    };
    await atomicWrite(join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
    return meta;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

function parseMeta(json: unknown, id: string): BackupMeta {
  if (typeof json !== 'object' || json === null)
    throw new Error('backup metadata is not an object');
  const meta = json as Record<string, unknown>;
  if (meta['schemaVersion'] !== BACKUP_SCHEMA_VERSION) {
    throw new Error(`unsupported backup schema version ${String(meta['schemaVersion'])}`);
  }
  if (meta['id'] !== id) throw new Error('backup metadata does not match its directory');
  if (typeof meta['createdAt'] !== 'string' || typeof meta['label'] !== 'string') {
    throw new Error('backup metadata is incomplete');
  }
  if (typeof meta['clonkVersion'] !== 'string') throw new Error('backup metadata is incomplete');
  if (!Array.isArray(meta['files'])) throw new Error('backup metadata has no file list');

  const files: BackupFile[] = (meta['files'] as unknown[]).map((entry) => {
    if (typeof entry !== 'object' || entry === null) throw new Error('bad backup file entry');
    const { path, existed, mode } = entry as Record<string, unknown>;
    if (typeof path !== 'string') throw new Error('bad backup file entry');
    assertSafeRelativePath(path);
    if (typeof existed !== 'boolean') throw new Error(`bad backup entry for '${path}'`);
    if (
      mode !== undefined &&
      (!Number.isInteger(mode) || (mode as number) < 0 || (mode as number) > 0o777)
    ) {
      throw new Error(`bad mode for '${path}'`);
    }
    return mode === undefined ? { path, existed } : { path, existed, mode: mode as number };
  });
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    id,
    createdAt: meta['createdAt'],
    label: meta['label'],
    clonkVersion: meta['clonkVersion'],
    files,
  };
}

async function readMeta(projectRoot: string, id: string): Promise<BackupMeta> {
  const raw = await readFile(join(backupPath(projectRoot, id), 'meta.json'), 'utf8');
  return parseMeta(JSON.parse(raw) as unknown, id);
}

export interface BackupListing {
  backups: BackupMeta[];
  /** Directories that look like backups but could not be read, so the user can be told. */
  invalid: { id: string; reason: string }[];
}

/** Lists backups, newest first. */
export async function listBackups(projectRoot: string): Promise<BackupListing> {
  let names: string[];
  try {
    names = await readdir(backupsDir(projectRoot));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { backups: [], invalid: [] };
    throw error;
  }
  const listing: BackupListing = { backups: [], invalid: [] };
  for (const name of names.filter((n) => BACKUP_ID.test(n))) {
    try {
      listing.backups.push(await readMeta(projectRoot, name));
    } catch (error) {
      listing.invalid.push({
        id: name,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  listing.backups.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  return listing;
}

export interface RestoreResult {
  restored: string[];
  removed: string[];
  /** Backup taken of the current state just before restoring, so a restore can itself be undone. */
  safetyBackupId: string | null;
}

/**
 * Puts the backed-up files back and removes the ones the original operation created. Unless told
 * otherwise it first snapshots the current state, because a restore overwrites files.
 */
export async function restoreBackup(
  projectRoot: string,
  id: string,
  options: { clonkVersion: string; safetyBackup?: boolean; now?: () => Date },
): Promise<RestoreResult> {
  const meta = await readMeta(projectRoot, id);
  const dir = backupPath(projectRoot, id);

  // Resolve every destination first: a bad path must abort before anything is touched.
  const destinations = new Map<string, string>();
  for (const file of meta.files) {
    destinations.set(file.path, await resolveInsideReal(projectRoot, file.path));
  }

  let safetyBackupId: string | null = null;
  if (options.safetyBackup !== false) {
    const safety = await createBackup(
      projectRoot,
      meta.files.map((f) => f.path),
      {
        label: `before restoring ${id}`,
        clonkVersion: options.clonkVersion,
        ...(options.now === undefined ? {} : { now: options.now }),
      },
    );
    safetyBackupId = safety.id;
  }

  const result: RestoreResult = { restored: [], removed: [], safetyBackupId };
  for (const file of meta.files) {
    const destination = destinations.get(file.path) as string;
    if (file.existed) {
      const content = await readFile(join(dir, 'files', ...file.path.split('/')));
      await atomicWrite(destination, content, file.mode);
      if (file.mode !== undefined) await chmod(destination, file.mode);
      result.restored.push(file.path);
    } else {
      await rm(destination, { force: true });
      result.removed.push(file.path);
    }
  }
  return result;
}
