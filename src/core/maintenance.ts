import { readFile, rm } from 'node:fs/promises';
import { createBackup, restoreBackup } from './backup.js';
import type { Catalog, Component } from './catalog.js';
import { type ProjectConfig, loadProjectConfig } from './config.js';
import { detectProject } from './detect.js';
import { InstallError, SECTION_ID, applyInstall, planInstall, sectionStyleFor } from './install.js';
import { loadManifest } from './manifest.js';
import { type Json, readManagedSection, removeManagedSection } from './merge.js';
import { resolveInsideReal } from './safe-path.js';
import { inspectProject, jsonContains } from './state.js';
import { atomicWrite } from './fs-util.js';
import { baseDir } from './paths.js';
import { type UpgradeItem, applyUpgrade, planUpgrade } from './upgrade.js';

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Takes a manual snapshot of everything clonk tracks. Returns null if the project has no clonk. */
export async function backupProject(
  projectRoot: string,
  clonkVersion: string,
): Promise<{ id: string; files: number } | null> {
  const loaded = await loadManifest(projectRoot);
  if (loaded.status === 'missing') return null;
  const tracked = loaded.status === 'ok' ? Object.keys(loaded.manifest.files) : [];
  const paths = [
    ...tracked,
    ...tracked.map((p) => `.clonk/base/${p}`),
    '.clonk/manifest.json',
    '.clonk/config.json',
    '.clonk/overrides.json',
  ];
  const meta = await createBackup(projectRoot, paths, { label: 'manual', clonkVersion });
  return { id: meta.id, files: meta.files.filter((f) => f.existed).length };
}

// ---------------------------------------------------------------- repair

export interface RepairPlan {
  /** Components whose installed content was found on disk, so they are tracked again. */
  adopted: Component[];
  config: ProjectConfig;
  configRebuilt: boolean;
  /** Tracked files missing from disk, to be put back (only when the manifest itself is fine). */
  restore: UpgradeItem[];
}

async function holds(projectRoot: string, component: Component): Promise<boolean> {
  let parts = 0;
  for (const file of component.files) {
    parts++;
    const text = await readIfExists(await resolveInsideReal(projectRoot, file.path));
    if (text !== file.content) return false;
  }
  for (const [path, fragment] of Object.entries(component.merge)) {
    parts++;
    const text = await readIfExists(await resolveInsideReal(projectRoot, path));
    if (text === null) return false;
    try {
      if (!jsonContains(JSON.parse(text) as Json, fragment)) return false;
    } catch {
      return false;
    }
  }
  if (component.claudeMd !== null) {
    parts++;
    const text = await readIfExists(await resolveInsideReal(projectRoot, 'CLAUDE.md'));
    const body = text === null ? null : readManagedSection(text, SECTION_ID, 'html');
    if (body === null || !body.includes(component.claudeMd)) return false;
  }
  if (component.gitignore.length > 0) {
    parts++;
    const text = await readIfExists(await resolveInsideReal(projectRoot, '.gitignore'));
    const body = text === null ? null : readManagedSection(text, SECTION_ID, 'hash');
    if (body === null) return false;
    const lines = new Set(body.split('\n'));
    if (!component.gitignore.every((l) => lines.has(l))) return false;
  }
  return parts > 0;
}

/**
 * Works out what repair would do. With a lost manifest: track every component whose content is
 * found intact on disk. With a healthy manifest: put back tracked files that are missing from
 * disk (files you changed are never touched). Returns null when there is nothing to repair.
 */
export async function planRepair(
  projectRoot: string,
  catalog: Catalog,
): Promise<RepairPlan | null> {
  if ((await loadManifest(projectRoot)).status === 'ok') {
    const planned = await planUpgrade(projectRoot, catalog);
    if (planned.status !== 'ok') return null;
    const restore = planned.plan.items.filter((i) => i.action === 'restore');
    if (restore.length === 0) return null;
    const config = await loadProjectConfig(projectRoot);
    if (config.status !== 'ok') return null;
    return { adopted: [], config: config.config, configRebuilt: false, restore };
  }
  const adopted: Component[] = [];
  for (const component of catalog.components) {
    if (await holds(projectRoot, component)) adopted.push(component);
  }
  const loaded = await loadProjectConfig(projectRoot);
  if (loaded.status === 'ok') {
    return { adopted, config: loaded.config, configRebuilt: false, restore: [] };
  }
  const detection = await detectProject(projectRoot);
  return {
    adopted,
    restore: [],
    configRebuilt: true,
    config: {
      schemaVersion: 1,
      preset: 'default',
      scm: detection.scm ?? 'none',
      stack: detection.stacks[0] ?? null,
      gitFlow: adopted.some((c) => c.id === 'rule/gitflow') ? 'release' : 'main',
    },
  };
}

/**
 * Records the components found by planRepair as installed (files on disk are not changed), or
 * restores missing files after a backup.
 */
export async function applyRepair(
  projectRoot: string,
  plan: RepairPlan,
  clonkVersion: string,
): Promise<{ backupId: string; tracked: number; restored: string[] }> {
  if (plan.restore.length > 0) {
    const result = await applyUpgrade(
      projectRoot,
      { items: plan.restore, kept: [], pinned: [], notes: [] },
      { clonkVersion },
    );
    return { backupId: result.backupId, tracked: 0, restored: result.written };
  }
  const install = await planInstall(projectRoot, plan.adopted);
  // Adopt, never write: the point is to record what is already on disk.
  const adoptOnly = {
    changes: install.changes.map((c) => ({ ...c, action: 'unchanged' as const })),
  };
  const result = await applyInstall(projectRoot, adoptOnly, { clonkVersion, config: plan.config });
  return { backupId: result.backupId, tracked: result.adopted.length, restored: [] };
}

// ---------------------------------------------------------------- delete

export interface DeletePlan {
  /** Whole files clonk installed and you have not changed. */
  remove: string[];
  /** Files where only clonk's managed section is removed. */
  stripSection: string[];
  /** Files you changed, left in place. */
  keep: string[];
  /** Shared JSON files holding settings clonk added; clonk cannot tell which are yours. */
  json: string[];
}

export async function planDelete(
  projectRoot: string,
  catalog: Catalog,
): Promise<
  | { status: 'ok'; plan: DeletePlan }
  | { status: 'not-initialised' }
  | { status: 'broken'; reason: string }
> {
  const inspected = await inspectProject(projectRoot, catalog);
  if (inspected.status !== 'ok') return inspected;
  const plan: DeletePlan = { remove: [], stripSection: [], keep: [], json: [] };
  for (const file of inspected.state.files) {
    if (file.health === 'missing') continue;
    if (file.entry.strategy === 'json') plan.json.push(file.path);
    else if (file.entry.strategy === 'section') plan.stripSection.push(file.path);
    else if (file.health === 'clean' || file.health === 'outdated') plan.remove.push(file.path);
    else plan.keep.push(file.path);
  }
  return { status: 'ok', plan };
}

/** Removes what planDelete listed, plus clonk's own records, after a backup. Backups are kept. */
export async function applyDelete(
  projectRoot: string,
  plan: DeletePlan,
  clonkVersion: string,
): Promise<{ backupId: string }> {
  const loaded = await loadManifest(projectRoot);
  const tracked = loaded.status === 'ok' ? Object.keys(loaded.manifest.files) : [];
  const touched = [
    ...plan.remove,
    ...plan.stripSection,
    ...tracked.map((p) => `.clonk/base/${p}`),
    '.clonk/manifest.json',
    '.clonk/config.json',
  ];
  const backup = await createBackup(projectRoot, touched, { label: 'remove all', clonkVersion });
  try {
    for (const path of plan.remove) {
      await rm(await resolveInsideReal(projectRoot, path), { force: true });
    }
    for (const path of plan.stripSection) {
      const target = await resolveInsideReal(projectRoot, path);
      const text = await readIfExists(target);
      if (text === null) continue;
      const stripped = removeManagedSection(text, SECTION_ID, sectionStyleFor(path));
      if (stripped.trim() === '') await rm(target, { force: true });
      else await atomicWrite(target, stripped);
    }
    await rm(baseDir(projectRoot), { recursive: true, force: true });
    await rm(await resolveInsideReal(projectRoot, '.clonk/manifest.json'), { force: true });
    await rm(await resolveInsideReal(projectRoot, '.clonk/config.json'), { force: true });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    try {
      await restoreBackup(projectRoot, backup.id, { clonkVersion, safetyBackup: false });
    } catch (rollbackError) {
      throw new InstallError(
        `${reason}. Rolling back also failed (${String(rollbackError)}); restore backup ${backup.id} by hand.`,
        false,
      );
    }
    throw new InstallError(`${reason}. Every change was rolled back.`, true);
  }
  return { backupId: backup.id };
}
