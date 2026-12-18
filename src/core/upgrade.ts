import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { createBackup, restoreBackup } from './backup.js';
import type { Catalog, Component } from './catalog.js';
import { atomicWrite } from './fs-util.js';
import { sha256 } from './hash.js';
import { InstallError, SECTION_ID, planInstall, sectionStyleFor } from './install.js';
import { type Manifest, type Strategy, loadManifest, saveManifest } from './manifest.js';
import { type Json, mergeJsonAdditive, mergeText, upsertManagedSection } from './merge.js';
import { loadOverrides } from './overrides.js';
import { resolveInsideReal } from './safe-path.js';
import { type FileState, inspectProject } from './state.js';

export type UpgradeAction =
  /** You have not touched it; the template changed. */
  | 'update'
  /** You and the template both changed it, and the changes combine cleanly. */
  | 'merge'
  /** You and the template changed the same lines, or the file cannot be merged automatically. */
  | 'conflict'
  /** Missing from disk; put it back. */
  | 'restore'
  /** A file the templates now ship that this project does not have yet. */
  | 'add'
  /** The templates no longer ship it; stop tracking it and leave the file alone. */
  | 'untrack';

export interface UpgradeItem {
  path: string;
  action: UpgradeAction;
  strategy: Strategy;
  components: string[];
  mode: number | undefined;
  /** What to record as the new installed version; null when untracking. */
  artifact: string | null;
  /** The whole file as clonk would leave it (for a conflict: with clonk's side taken). */
  newContent: string | null;
  /** Conflicts only: the whole file with conflict markers, or null when markers make no sense. */
  markerContent: string | null;
  reason?: string;
}

export interface UpgradePlan {
  items: UpgradeItem[];
  /** Files you changed that the templates did not: yours, left alone. */
  kept: string[];
  /** Paths excluded by .clonk/overrides.json. */
  pinned: string[];
  /** Things worth telling the user that are not changes. */
  notes: string[];
}

export type Resolution = 'mine' | 'theirs' | 'markers';

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function jsonText(value: Json): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The whole file that results from putting `artifact` into the current file text. */
function render(
  root: string,
  path: string,
  strategy: Strategy,
  fileText: string | null,
  artifact: string,
): { content: string } | { error: string } {
  if (strategy === 'file') return { content: artifact };
  if (strategy === 'section') {
    const start = fileText ?? (path === 'CLAUDE.md' ? `# ${basename(root)}\n\n` : '');
    return { content: upsertManagedSection(start, SECTION_ID, artifact, sectionStyleFor(path)) };
  }
  if (fileText === null) return { content: artifact };
  let existing: Json;
  try {
    existing = JSON.parse(fileText) as Json;
  } catch {
    return { error: 'the file is not valid JSON, so clonk cannot merge into it' };
  }
  if (typeof existing !== 'object' || existing === null || Array.isArray(existing)) {
    return { error: 'the file is not a JSON object, so clonk cannot merge into it' };
  }
  return {
    content: jsonText(mergeJsonAdditive(existing, JSON.parse(artifact) as Json).value as Json),
  };
}

async function planFile(
  root: string,
  file: FileState,
  fileText: string | null,
): Promise<UpgradeItem | null> {
  const { entry, path } = file;
  const common = {
    path,
    strategy: entry.strategy,
    components: entry.components,
    mode: entry.mode,
  };
  const next = file.next;
  if (next === null) return null;

  if (file.health === 'outdated' || file.health === 'missing') {
    const rendered = render(root, path, entry.strategy, fileText, next);
    if ('error' in rendered) {
      return {
        ...common,
        action: 'conflict',
        artifact: next,
        newContent: null,
        markerContent: null,
        reason: rendered.error,
      };
    }
    return {
      ...common,
      action: file.health === 'missing' ? 'restore' : 'update',
      artifact: next,
      newContent: rendered.content,
      markerContent: null,
    };
  }

  // conflicted: you and the templates both changed it.
  if (entry.strategy === 'json') {
    const rendered = render(root, path, 'json', fileText, next);
    if ('error' in rendered) {
      return {
        ...common,
        action: 'conflict',
        artifact: next,
        newContent: null,
        markerContent: null,
        reason: rendered.error,
      };
    }
    return {
      ...common,
      action: 'merge',
      artifact: next,
      newContent: rendered.content,
      markerContent: null,
    };
  }
  if (file.base === null || file.local === null) return null;
  const merged = mergeText(file.base, file.local, next);
  const theirs = render(root, path, entry.strategy, fileText, next);
  const withMarkers = render(root, path, entry.strategy, fileText, merged.text);
  if ('error' in theirs || 'error' in withMarkers) return null;
  if (merged.conflicts === 0) {
    return {
      ...common,
      action: 'merge',
      artifact: next,
      newContent: withMarkers.content,
      markerContent: null,
    };
  }
  return {
    ...common,
    action: 'conflict',
    artifact: next,
    newContent: theirs.content,
    markerContent: withMarkers.content,
    reason: `${String(merged.conflicts)} place(s) where you and the templates changed the same lines`,
  };
}

/** Works out what upgrading would do. Reads the project; writes nothing. */
export async function planUpgrade(
  projectRoot: string,
  catalog: Catalog,
): Promise<
  | { status: 'ok'; plan: UpgradePlan }
  | { status: 'not-initialised' }
  | { status: 'broken'; reason: string }
> {
  const inspected = await inspectProject(projectRoot, catalog);
  if (inspected.status !== 'ok') return inspected;
  const { state } = inspected;
  const overrides = await loadOverrides(projectRoot);
  const pinned = new Set(overrides.pinned);

  const plan: UpgradePlan = { items: [], kept: [], pinned: [], notes: [] };
  for (const file of state.files) {
    if (pinned.has(file.path)) {
      plan.pinned.push(file.path);
      continue;
    }
    const stillShipped = file.entry.components.every((id) => catalog.get(id) !== undefined);
    if (file.next === null) {
      if (stillShipped) {
        plan.items.push({
          path: file.path,
          action: 'untrack',
          strategy: file.entry.strategy,
          components: file.entry.components,
          mode: file.entry.mode,
          artifact: null,
          newContent: null,
          markerContent: null,
        });
      } else if (file.health !== 'clean') {
        plan.notes.push(
          `${file.path}: its component is no longer shipped by this clonk; left alone`,
        );
      }
      continue;
    }
    if (file.health === 'clean') continue;
    if (file.health === 'modified') {
      plan.kept.push(file.path);
      continue;
    }
    const target = await resolveInsideReal(projectRoot, file.path);
    const item = await planFile(projectRoot, file, await readIfExists(target));
    if (item !== null) plan.items.push(item);
  }

  // Files that components already installed here now ship in addition.
  const known: Component[] = [];
  for (const id of new Set(Object.values(state.manifest.files).flatMap((e) => e.components))) {
    const component = catalog.get(id);
    if (component !== undefined) known.push(component);
  }
  const wanted = await planInstall(projectRoot, known);
  for (const change of wanted.changes) {
    if (change.strategy === 'lines') continue;
    if (change.path in state.manifest.files || pinned.has(change.path)) continue;
    if (change.action === 'conflict') {
      plan.notes.push(
        `${change.path}: a new template file, but you already have a different file there; left alone`,
      );
      continue;
    }
    plan.items.push({
      path: change.path,
      action: 'add',
      strategy: change.strategy,
      components: change.components,
      mode: change.mode,
      artifact: change.artifact,
      newContent: change.newContent,
      markerContent: null,
    });
  }
  plan.items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { status: 'ok', plan };
}

export interface UpgradeResult {
  backupId: string;
  written: string[];
  untracked: string[];
  /** Conflicts left as they were because you chose to keep your version (or did not choose). */
  keptMine: string[];
}

/**
 * Applies an upgrade plan. Conflicts without a resolution keep your file, so nothing of yours is
 * ever overwritten unless a person said so. Everything touched is backed up first and rolled back
 * if any step fails.
 */
export async function applyUpgrade(
  projectRoot: string,
  plan: UpgradePlan,
  options: { clonkVersion: string; resolutions?: ReadonlyMap<string, Resolution> },
): Promise<UpgradeResult> {
  const resolutions = options.resolutions ?? new Map<string, Resolution>();
  interface Step {
    item: UpgradeItem;
    content: string | null;
  }
  const steps: Step[] = [];
  const keptMine: string[] = [];
  for (const item of plan.items) {
    if (item.action !== 'conflict') {
      steps.push({ item, content: item.newContent });
      continue;
    }
    const choice = resolutions.get(item.path) ?? 'mine';
    if (choice === 'mine') keptMine.push(item.path);
    else if (choice === 'theirs' && item.newContent !== null)
      steps.push({ item, content: item.newContent });
    else if (choice === 'markers' && item.markerContent !== null) {
      steps.push({ item, content: item.markerContent });
    } else keptMine.push(item.path);
  }

  const loaded = await loadManifest(projectRoot);
  if (loaded.status !== 'ok') throw new InstallError('the manifest cannot be read', false);
  const manifest: Manifest = loaded.manifest;

  const touched = [
    ...steps.flatMap((s) => (s.content === null ? [] : [s.item.path])),
    ...steps.map((s) => `.clonk/base/${s.item.path}`),
    '.clonk/manifest.json',
  ];
  const backup = await createBackup(projectRoot, touched, {
    label: 'upgrade',
    clonkVersion: options.clonkVersion,
  });

  try {
    for (const { item, content } of steps) {
      const base = await resolveInsideReal(projectRoot, `.clonk/base/${item.path}`);
      if (item.action === 'untrack') {
        await rm(base, { force: true });
        Reflect.deleteProperty(manifest.files, item.path);
        continue;
      }
      if (content !== null && item.artifact !== null) {
        const target = await resolveInsideReal(projectRoot, item.path);
        await atomicWrite(target, content, item.mode);
        await mkdir(dirname(base), { recursive: true });
        await atomicWrite(base, item.artifact);
        manifest.files[item.path] = {
          hash: sha256(item.artifact),
          strategy: item.strategy,
          components: item.components,
          templateVersion: options.clonkVersion,
          ...(item.mode === undefined ? {} : { mode: item.mode }),
        };
      }
    }
    manifest.clonkVersion = options.clonkVersion;
    await saveManifest(projectRoot, manifest);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    try {
      await restoreBackup(projectRoot, backup.id, {
        clonkVersion: options.clonkVersion,
        safetyBackup: false,
      });
    } catch (rollbackError) {
      throw new InstallError(
        `${reason}. Rolling back also failed (${String(rollbackError)}); restore backup ${backup.id} from .clonk/backups/ by hand.`,
        false,
      );
    }
    throw new InstallError(`${reason}. Every change was rolled back.`, true);
  }

  return {
    backupId: backup.id,
    written: steps.filter((s) => s.item.action !== 'untrack').map((s) => s.item.path),
    untracked: steps.filter((s) => s.item.action === 'untrack').map((s) => s.item.path),
    keptMine,
  };
}
