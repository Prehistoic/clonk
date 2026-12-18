import { readFile } from 'node:fs/promises';
import { createBackup, restoreBackup } from './backup.js';
import type { Catalog, Component } from './catalog.js';
import { atomicWrite } from './fs-util.js';
import { sha256 } from './hash.js';
import { InstallError, planInstall } from './install.js';
import { loadManifest, saveManifest } from './manifest.js';
import { type Json, mergeJson3 } from './merge.js';
import { resolveInsideReal } from './safe-path.js';

export const PERMISSION_LEVELS = ['relaxed', 'strict'] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];
/** What `clonk user init` preselects: the one that asks before destructive actions. */
export const DEFAULT_PERMISSION_LEVEL: PermissionLevel = 'relaxed';

/**
 * The single permissions component of clonk 1.1.0, before there were levels. It is no longer
 * shipped; an install that lists it has no level until `clonk user permissions` picks one.
 */
export const LEGACY_PERMISSIONS = 'user/permissions';

/**
 * The component behind each level. The level is not stored anywhere else: it is whichever of these
 * components the manifest lists for settings.json, so it cannot disagree with what was installed.
 */
export const LEVEL_COMPONENTS: Record<PermissionLevel, string> = {
  relaxed: 'user/permissions-relaxed',
  strict: 'user/permissions-strict',
};

export const LEVEL_DESCRIPTIONS: Record<PermissionLevel, { label: string; hint: string }> = {
  relaxed: {
    label: 'Relaxed',
    hint: 'auto mode decides; only force pushes, secrets and sudo are blocked or asked',
  },
  strict: {
    label: 'Strict',
    hint: 'pushes, resets and cleans ask; rm -rf and sudo are denied; force pushes and secrets blocked',
  },
};

export const SETTINGS_PATH = 'settings.json';

export function isPermissionLevel(value: string): value is PermissionLevel {
  return (PERMISSION_LEVELS as readonly string[]).includes(value);
}

/** True for the components that are alternatives of one another (the levels). */
export function isLevelComponent(id: string): boolean {
  return Object.values(LEVEL_COMPONENTS).includes(id);
}

/** The level a list of component ids stands for, or null when none of the levels is installed. */
export function levelOf(ids: readonly string[]): PermissionLevel | null {
  return PERMISSION_LEVELS.find((level) => ids.includes(LEVEL_COMPONENTS[level])) ?? null;
}

export interface LevelChange {
  /** The level being left; null when settings.json came from the old level-less component. */
  from: PermissionLevel | null;
  to: PermissionLevel;
  /** Components that now own settings.json. */
  components: string[];
  /** What the new level contributes to settings.json (the whole combined artifact). */
  artifact: string;
  oldContent: string;
  newContent: string;
  /** JSON paths where you and the templates disagree and your value was kept. */
  keptDifferences: string[];
}

export type LevelPlan =
  | { status: 'ok'; change: LevelChange }
  | { status: 'unchanged'; level: PermissionLevel }
  | { status: 'not-installed' }
  | { status: 'broken'; reason: string };

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** The level installed in `root`, or null when none is (see `hasLegacyPermissions`). */
export async function currentLevel(root: string): Promise<PermissionLevel | null> {
  const loaded = await loadManifest(root);
  if (loaded.status !== 'ok') return null;
  return levelOf(loaded.manifest.files[SETTINGS_PATH]?.components ?? []);
}

/** True when settings.json was written by the old, level-less permissions component. */
export async function hasLegacyPermissions(root: string): Promise<boolean> {
  const loaded = await loadManifest(root);
  if (loaded.status !== 'ok') return false;
  return (loaded.manifest.files[SETTINGS_PATH]?.components ?? []).includes(LEGACY_PERMISSIONS);
}

/**
 * Works out what switching to `target` does to settings.json. It is a three-way merge: the
 * previous level's artifact (kept in .clonk/base) is the base, your file is local and the new
 * level's artifact is next. Entries only the old level added are removed unless you changed them;
 * the new level's entries are added; everything you added yourself stays. Reads only.
 */
export async function planLevelChange(
  root: string,
  catalog: Catalog,
  target: PermissionLevel,
): Promise<LevelPlan> {
  const loaded = await loadManifest(root);
  if (loaded.status === 'missing') return { status: 'not-installed' };
  if (loaded.status !== 'ok') return { status: 'broken', reason: 'the manifest cannot be read' };
  const entry = loaded.manifest.files[SETTINGS_PATH];
  const from = levelOf(entry?.components ?? []);
  const legacy = entry?.components.includes(LEGACY_PERMISSIONS) === true;
  if (entry === undefined || (from === null && !legacy)) return { status: 'not-installed' };
  if (from === target) return { status: 'unchanged', level: from };

  // Only the components that write settings.json shape its artifact, so only they are planned.
  const withLevel = (level: PermissionLevel): Component[] =>
    entry.components
      .map((id) =>
        isLevelComponent(id) || id === LEGACY_PERMISSIONS ? LEVEL_COMPONENTS[level] : id,
      )
      .flatMap((id) => catalog.get(id) ?? []);
  const nextPlan = await planInstall(root, withLevel(target));
  const artifact = nextPlan.changes.find((c) => c.path === SETTINGS_PATH)?.artifact;
  if (artifact === undefined) return { status: 'broken', reason: 'the templates have no settings' };
  const nextComponents = nextPlan.changes.find((c) => c.path === SETTINGS_PATH)?.components ?? [];

  const localText = await readIfExists(await resolveInsideReal(root, SETTINGS_PATH));
  if (localText === null) {
    return { status: 'broken', reason: 'settings.json is missing; run `clonk user repair` first' };
  }
  let local: Json;
  try {
    local = JSON.parse(localText) as Json;
  } catch {
    return { status: 'broken', reason: 'settings.json is not valid JSON, so clonk cannot merge' };
  }
  let base: string | null = await readIfExists(
    await resolveInsideReal(root, `.clonk/base/${SETTINGS_PATH}`),
  );
  if (base !== null && sha256(base) !== entry.hash) base = null;
  if (base === null && from !== null) {
    // The record of what was installed is gone or damaged: rebuild it from the current templates.
    const rebuilt = await planInstall(root, withLevel(from));
    base = rebuilt.changes.find((c) => c.path === SETTINGS_PATH)?.artifact ?? null;
  }
  if (base === null) {
    return {
      status: 'broken',
      reason: 'the record of what clonk installed in settings.json is missing or damaged',
    };
  }

  const merged = mergeJson3(JSON.parse(base) as Json, local, JSON.parse(artifact) as Json);
  return {
    status: 'ok',
    change: {
      from,
      to: target,
      components: nextComponents,
      artifact,
      oldContent: localText,
      newContent: `${JSON.stringify(merged.value, null, 2)}\n`,
      keptDifferences: merged.conflicts,
    },
  };
}

/** Writes the level change after backing up what it touches; rolls back if any step fails. */
export async function applyLevelChange(
  root: string,
  change: LevelChange,
  clonkVersion: string,
): Promise<{ backupId: string }> {
  const loaded = await loadManifest(root);
  const entry = loaded.status === 'ok' ? loaded.manifest.files[SETTINGS_PATH] : undefined;
  if (loaded.status !== 'ok' || entry === undefined) {
    throw new InstallError('the manifest cannot be read', false);
  }
  const backup = await createBackup(
    root,
    [SETTINGS_PATH, `.clonk/base/${SETTINGS_PATH}`, '.clonk/manifest.json'],
    { label: `permissions ${change.from} to ${change.to}`, clonkVersion },
  );
  try {
    await atomicWrite(await resolveInsideReal(root, SETTINGS_PATH), change.newContent, entry.mode);
    await atomicWrite(
      await resolveInsideReal(root, `.clonk/base/${SETTINGS_PATH}`),
      change.artifact,
    );
    loaded.manifest.files[SETTINGS_PATH] = {
      ...entry,
      hash: sha256(change.artifact),
      components: change.components,
      templateVersion: clonkVersion,
    };
    await saveManifest(root, loaded.manifest);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    try {
      await restoreBackup(root, backup.id, { clonkVersion, safetyBackup: false });
    } catch (rollbackError) {
      throw new InstallError(
        `${reason}. Rolling back also failed (${String(rollbackError)}); restore backup ${backup.id} from .clonk/backups/ by hand.`,
        false,
      );
    }
    throw new InstallError(`${reason}. Every change was rolled back.`, true);
  }
  return { backupId: backup.id };
}
