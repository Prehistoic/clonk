import { readFile } from 'node:fs/promises';
import type { Catalog, Component } from './catalog.js';
import { type ProjectConfig, loadProjectConfig } from './config.js';
import { sha256 } from './hash.js';
import { SECTION_ID, planInstall, sectionStyleFor } from './install.js';
import { type Manifest, type ManifestEntry, loadManifest } from './manifest.js';
import { type Json, jsonEqual, readManagedSection } from './merge.js';
import { resolveInsideReal } from './safe-path.js';

/**
 * - clean: exactly what clonk installed, and the templates have not changed.
 * - outdated: untouched by you, but a newer template exists (an upgrade would apply it cleanly).
 * - modified: you changed it; the templates have not.
 * - conflicted: you changed it and the templates changed too (an upgrade needs a merge).
 * - missing: the file, or clonk's section of it, is gone.
 */
export type FileHealth = 'clean' | 'outdated' | 'modified' | 'conflicted' | 'missing';

export interface FileState {
  path: string;
  entry: ManifestEntry;
  health: FileHealth;
  /** What clonk installed (from .clonk/base), or null if the base copy is missing or damaged. */
  base: string | null;
  /** What is on disk now: the file, the managed section body, or the JSON file text. */
  local: string | null;
  /** What the current templates would install, or null if a component no longer exists. */
  next: string | null;
  /** Things that are wrong beyond the health value, in words for the user. */
  problems: string[];
}

export interface ProjectState {
  manifest: Manifest;
  config: ProjectConfig | null;
  configProblem: string | null;
  files: FileState[];
  /** Component ids recorded in the manifest that this clonk version no longer ships. */
  unknownComponents: string[];
}

export type InspectResult =
  | { status: 'ok'; state: ProjectState }
  | { status: 'not-initialised' }
  | { status: 'broken'; reason: string };

/** True when every entry of `wanted` is present in `actual` (extra entries in `actual` are fine). */
export function jsonContains(actual: Json | undefined, wanted: Json | undefined): boolean {
  if (wanted === undefined) return true;
  if (actual === undefined) return false;
  if (Array.isArray(wanted)) {
    return Array.isArray(actual) && wanted.every((w) => actual.some((a) => jsonEqual(a, w)));
  }
  if (typeof wanted === 'object' && wanted !== null) {
    if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) return false;
    return Object.entries(wanted).every(([key, value]) => jsonContains(actual[key], value));
  }
  return actual === wanted;
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function readBase(projectRoot: string, path: string): Promise<string | null> {
  return readIfExists(await resolveInsideReal(projectRoot, `.clonk/base/${path}`));
}

/** What is on disk for a tracked path, in the same form as the base artifact. */
async function readLocal(
  projectRoot: string,
  path: string,
  entry: ManifestEntry,
  problems: string[],
): Promise<string | null> {
  const content = await readIfExists(await resolveInsideReal(projectRoot, path));
  if (content === null) return null;
  if (entry.strategy === 'section') {
    return readManagedSection(content, SECTION_ID, sectionStyleFor(path));
  }
  if (entry.strategy === 'json') {
    try {
      JSON.parse(content);
    } catch (error) {
      problems.push(`is not valid JSON: ${(error as Error).message}`);
    }
  }
  return content;
}

function judge(
  entry: ManifestEntry,
  base: string | null,
  local: string | null,
  next: string | null,
): FileHealth {
  if (local === null) return 'missing';
  const baseMatches =
    base === null
      ? false
      : entry.strategy === 'json'
        ? (() => {
            try {
              return jsonContains(JSON.parse(local) as Json, JSON.parse(base) as Json);
            } catch {
              return false;
            }
          })()
        : local === base;
  const templateChanged = next !== null && sha256(next) !== entry.hash;
  if (!baseMatches) return templateChanged ? 'conflicted' : 'modified';
  return templateChanged ? 'outdated' : 'clean';
}

/**
 * Compares, for every file clonk installed, what was installed, what is on disk and what the
 * current templates would install. Read-only.
 */
export async function inspectProject(
  projectRoot: string,
  catalog: Catalog,
): Promise<InspectResult> {
  const loaded = await loadManifest(projectRoot);
  if (loaded.status === 'missing') return { status: 'not-initialised' };
  if (loaded.status === 'corrupt') return { status: 'broken', reason: loaded.reason };
  if (loaded.status === 'unsupported') {
    return {
      status: 'broken',
      reason: `unsupported manifest schema version ${String(loaded.schemaVersion)}`,
    };
  }
  const manifest = loaded.manifest;

  const configLoad = await loadProjectConfig(projectRoot);
  const config = configLoad.status === 'ok' ? configLoad.config : null;
  const configProblem =
    configLoad.status === 'ok'
      ? null
      : configLoad.status === 'missing'
        ? '.clonk/config.json is missing'
        : `.clonk/config.json is damaged: ${configLoad.reason}`;

  const ids = [...new Set(Object.values(manifest.files).flatMap((e) => e.components))].sort();
  const known: Component[] = [];
  const unknownComponents: string[] = [];
  for (const id of ids) {
    const component = catalog.get(id);
    if (component === undefined) unknownComponents.push(id);
    else known.push(component);
  }
  const wanted = await planInstall(projectRoot, known);
  const nextByPath = new Map(wanted.changes.map((c) => [c.path, c.artifact]));

  const files: FileState[] = [];
  for (const [path, entry] of Object.entries(manifest.files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const problems: string[] = [];
    const base = await readBase(projectRoot, path);
    if (base === null) problems.push('its base copy in .clonk/base is missing');
    else if (sha256(base) !== entry.hash)
      problems.push('its base copy does not match the manifest');
    const local = await readLocal(projectRoot, path, entry, problems);
    const stillShipped = entry.components.every((id) => catalog.get(id) !== undefined);
    const next = stillShipped ? (nextByPath.get(path) ?? null) : null;
    const baseUsable = base !== null && sha256(base) === entry.hash;
    files.push({
      path,
      entry,
      health: judge(entry, baseUsable ? base : null, local, next),
      base: baseUsable ? base : null,
      local,
      next,
      problems,
    });
  }
  return { status: 'ok', state: { manifest, config, configProblem, files, unknownComponents } };
}
