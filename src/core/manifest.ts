import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { atomicWrite } from './fs-util.js';
import { isSha256 } from './hash.js';
import { backupsDir, manifestPath } from './paths.js';
import { assertSafeRelativePath } from './safe-path.js';

export const MANIFEST_SCHEMA_VERSION = 1;

/**
 * How clonk owns a path:
 * - `file`: clonk wrote the whole file.
 * - `json`: clonk contributes keys to a shared JSON file (settings.json, .mcp.json).
 * - `section`: clonk owns one marked section of a file the user owns (CLAUDE.md, .gitignore).
 */
export type Strategy = 'file' | 'json' | 'section';
export const STRATEGIES: readonly Strategy[] = ['file', 'json', 'section'];

export interface ManifestEntry {
  /**
   * SHA-256 of what clonk contributes to the path: the whole file, the JSON document it
   * contributed, or the section body. A different current value means the user edited it.
   */
  hash: string;
  strategy: Strategy;
  /** Catalog ids of the components that contribute to this path, sorted. */
  components: string[];
  /** clonk version whose template produced the file. */
  templateVersion: string;
  /** Unix permission bits when they matter (hook scripts need the executable bit). */
  mode?: number;
}

export interface Manifest {
  schemaVersion: typeof MANIFEST_SCHEMA_VERSION;
  clonkVersion: string;
  /** Keyed by project-relative POSIX path. Has no prototype, so a key like `__proto__` is just a key. */
  files: Record<string, ManifestEntry>;
}

export type LoadResult =
  | { status: 'ok'; manifest: Manifest }
  | { status: 'missing' }
  | { status: 'corrupt'; reason: string }
  | { status: 'unsupported'; schemaVersion: unknown };

export function emptyManifest(clonkVersion: string): Manifest {
  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    clonkVersion,
    files: Object.create(null) as Record<string, ManifestEntry>,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEntry(path: string, value: unknown): ManifestEntry {
  if (!isRecord(value)) throw new Error(`entry for '${path}' is not an object`);
  const { hash, strategy, components, templateVersion, mode } = value;
  if (!isSha256(hash)) throw new Error(`entry for '${path}' has an invalid hash`);
  if (typeof strategy !== 'string' || !(STRATEGIES as readonly string[]).includes(strategy)) {
    throw new Error(`entry for '${path}' has an invalid strategy`);
  }
  if (
    !Array.isArray(components) ||
    components.length === 0 ||
    components.some((c) => typeof c !== 'string' || c === '')
  ) {
    throw new Error(`entry for '${path}' needs a non-empty list of components`);
  }
  if (typeof templateVersion !== 'string' || templateVersion === '') {
    throw new Error(`entry for '${path}' has no templateVersion`);
  }
  if (
    mode !== undefined &&
    (!Number.isInteger(mode) || (mode as number) < 0 || (mode as number) > 0o777)
  ) {
    throw new Error(`entry for '${path}' has an invalid mode`);
  }
  return {
    hash,
    strategy: strategy as Strategy,
    components: components as string[],
    templateVersion,
    ...(mode === undefined ? {} : { mode: mode as number }),
  };
}

/** Validates untrusted JSON as a manifest. Throws a readable Error on the first problem. */
export function parseManifest(json: unknown): Manifest {
  if (!isRecord(json)) throw new Error('manifest is not a JSON object');
  const { clonkVersion, files } = json;
  if (typeof clonkVersion !== 'string' || clonkVersion === '') {
    throw new Error('manifest has no clonkVersion');
  }
  if (!isRecord(files)) throw new Error('manifest has no files table');

  const manifest = emptyManifest(clonkVersion);
  for (const [path, value] of Object.entries(files)) {
    assertSafeRelativePath(path); // throws UnsafePathError
    manifest.files[path] = parseEntry(path, value);
  }
  return manifest;
}

export async function loadManifest(projectRoot: string): Promise<LoadResult> {
  let raw: string;
  try {
    raw = await readFile(manifestPath(projectRoot), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'missing' };
    return { status: 'corrupt', reason: `cannot read manifest: ${(error as Error).message}` };
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    return { status: 'corrupt', reason: `manifest is not valid JSON: ${(error as Error).message}` };
  }

  if (isRecord(json) && json['schemaVersion'] !== MANIFEST_SCHEMA_VERSION) {
    return { status: 'unsupported', schemaVersion: json['schemaVersion'] };
  }

  try {
    return { status: 'ok', manifest: parseManifest(json) };
  } catch (error) {
    return { status: 'corrupt', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Where the previous good manifest is kept, so a bad write can always be rolled back. */
export function previousManifestPath(projectRoot: string): string {
  return join(backupsDir(projectRoot), 'manifest.previous.json');
}

/**
 * Saves the manifest atomically. If a valid manifest already exists, it is first copied to
 * `.clonk/backups/manifest.previous.json`; a corrupt one is not, so a bad file never replaces
 * the last good copy.
 */
export async function saveManifest(projectRoot: string, manifest: Manifest): Promise<void> {
  const current = await loadManifest(projectRoot);
  if (current.status === 'ok') {
    const previous = previousManifestPath(projectRoot);
    await mkdir(dirname(previous), { recursive: true });
    await copyFile(manifestPath(projectRoot), previous);
  }
  const sorted = Object.fromEntries(
    Object.entries(manifest.files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  const out = { ...manifest, files: sorted };
  await atomicWrite(manifestPath(projectRoot), `${JSON.stringify(out, null, 2)}\n`);
}
