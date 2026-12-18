import { readFile, readdir, rm, rmdir, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createBackup, restoreBackup } from './backup.js';
import type { Catalog, Component } from './catalog.js';
import {
  FLOW_RENOVATE,
  FLOW_RULES,
  GIT_FLOWS,
  type ProjectConfig,
  loadProjectConfig,
  saveProjectConfig,
} from './config.js';
import { atomicWrite } from './fs-util.js';
import { sha256 } from './hash.js';
import {
  type InstallPlan,
  InstallError,
  SECTION_ID,
  planInstall,
  sectionStyleFor,
} from './install.js';
import { type Manifest, loadManifest, saveManifest } from './manifest.js';
import {
  type Json,
  jsonEqual,
  mergeJsonAdditive,
  removeManagedSection,
  upsertManagedSection,
} from './merge.js';
import { resolveInsideReal } from './safe-path.js';
import { inspectProject } from './state.js';

/** The wrapper every stack's commands run through; init installs it together with the stack. */
export const RUN_TOOL = 'hook/run-tool';

/** A refusal the user can act on: the message says what is wrong and what to do instead. */
export class ComponentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ComponentError';
  }
}

export type Unavailable = { status: 'not-initialised' } | { status: 'broken'; reason: string };

/**
 * The components another one needs: the component ids listed in `requires` (that list also holds
 * tool names, which are skipped) and, for a stack, the run-tool wrapper.
 */
export function dependenciesOf(catalog: Catalog, component: Component): Component[] {
  const ids = [...component.requires, ...(component.kind === 'stack' ? [RUN_TOOL] : [])];
  return [...new Set(ids)].flatMap((id) => catalog.get(id) ?? []);
}

/** Resolves what the user typed to components, or says which names are unknown. */
export function resolveComponents(catalog: Catalog, queries: readonly string[]): Component[] {
  const found: Component[] = [];
  for (const query of queries) {
    const component = catalog.find(query);
    if (component === undefined) {
      const similar = catalog.suggest(query).slice(0, 5);
      throw new ComponentError(
        `Unknown component '${query}'.` +
          (similar.length > 0 ? ` Did you mean ${similar.join(', ')}?` : ' Run `clonk info`.'),
      );
    }
    if (component.kind === 'user') {
      throw new ComponentError(
        `${component.id} is a user-level component; it is installed by \`clonk user init\`.`,
      );
    }
    if (!found.includes(component)) found.push(component);
  }
  return found;
}

function installedIdsOf(manifest: Manifest): Set<string> {
  return new Set(Object.values(manifest.files).flatMap((e) => e.components));
}

interface Loaded {
  manifest: Manifest;
  config: ProjectConfig;
  installed: Set<string>;
}

async function loadProject(
  projectRoot: string,
): Promise<{ status: 'ok'; loaded: Loaded } | Unavailable> {
  const manifest = await loadManifest(projectRoot);
  if (manifest.status === 'missing') return { status: 'not-initialised' };
  if (manifest.status !== 'ok') {
    return {
      status: 'broken',
      reason: manifest.status === 'corrupt' ? manifest.reason : 'unsupported manifest version',
    };
  }
  const config = await loadProjectConfig(projectRoot);
  if (config.status !== 'ok') {
    return {
      status: 'broken',
      reason: config.status === 'missing' ? '.clonk/config.json is missing' : config.reason,
    };
  }
  return {
    status: 'ok',
    loaded: {
      manifest: manifest.manifest,
      config: config.config,
      installed: installedIdsOf(manifest.manifest),
    },
  };
}

/**
 * Refuses what the project's recorded choices rule out: the git flow is fixed after init, so the
 * other flow's rule and Renovate file are not offered, and a project has one stack.
 */
export function addBlocker(component: Component, config: ProjectConfig): string | null {
  const other = GIT_FLOWS.find((f) => f !== config.gitFlow);
  if (other !== undefined) {
    if (component.id === FLOW_RULES[other]) {
      return `${component.id} is for the '${other}' git flow, but this project uses '${config.gitFlow}'. The flow is fixed when you run \`clonk init\`; use ${FLOW_RULES[config.gitFlow]} instead.`;
    }
    if (component.id === FLOW_RENOVATE[other]) {
      return `${component.id} is for the '${other}' git flow, but this project uses '${config.gitFlow}'. Use ${FLOW_RENOVATE[config.gitFlow]} instead.`;
    }
  }
  if (component.kind === 'stack' && config.stack !== null && component.name !== config.stack) {
    return `${component.id} cannot be added: this project's stack is '${config.stack}'. Remove stack/${config.stack} first.`;
  }
  return null;
}

/** Components that could be added to this project: not installed and not ruled out. */
export function addableComponents(
  catalog: Catalog,
  installed: ReadonlySet<string>,
  config: ProjectConfig,
): Component[] {
  return catalog.components.filter(
    (c) =>
      c.kind !== 'user' &&
      !installed.has(c.id) &&
      !c.exclusiveWith.some((id) => installed.has(id)) &&
      addBlocker(c, config) === null,
  );
}

export interface AddPlan {
  /** What the user asked for. */
  requested: Component[];
  /** Components pulled in because a requested one needs them. */
  dependencies: Component[];
  /** Requested components that were installed already. */
  alreadyInstalled: Component[];
  plan: InstallPlan;
  /** The config to record: the stack is set when a stack component is added. */
  config: ProjectConfig;
  /** The manifest to extend. */
  manifest: Manifest;
}

/** Installed component ids and the config, for the prompts of `add` and `remove`. */
export async function loadInstalled(
  projectRoot: string,
): Promise<{ status: 'ok'; installed: Set<string>; config: ProjectConfig } | Unavailable> {
  const project = await loadProject(projectRoot);
  if (project.status !== 'ok') return project;
  return { status: 'ok', installed: project.loaded.installed, config: project.loaded.config };
}

/**
 * Plans adding components to an initialised project. Throws ComponentError for a refusal. The
 * plan covers the new components only, but shared files (settings, CLAUDE.md, .gitignore) are
 * planned with everything installed so their records stay complete.
 */
export async function planAdd(
  projectRoot: string,
  catalog: Catalog,
  queries: readonly string[],
): Promise<({ status: 'ok' } & AddPlan) | Unavailable> {
  const project = await loadProject(projectRoot);
  if (project.status !== 'ok') return project;
  const { manifest, config, installed } = project.loaded;

  const unknown = [...installed].filter((id) => catalog.get(id) === undefined);
  if (unknown.length > 0) {
    throw new ComponentError(
      `These installed components are not part of this clonk version: ${unknown.join(', ')}. Run \`clonk upgrade\` or update clonk first.`,
    );
  }

  const asked = resolveComponents(catalog, queries);
  const alreadyInstalled = asked.filter((c) => installed.has(c.id));
  const requested = asked.filter((c) => !installed.has(c.id));
  const dependencies: Component[] = [];
  const queue = [...requested];
  while (queue.length > 0) {
    const next = queue.shift() as Component;
    for (const dep of dependenciesOf(catalog, next)) {
      if (installed.has(dep.id) || requested.includes(dep) || dependencies.includes(dep)) continue;
      dependencies.push(dep);
      queue.push(dep);
    }
  }
  const added = [...requested, ...dependencies];

  for (const component of added) {
    const blocker = addBlocker(component, config);
    if (blocker !== null) throw new ComponentError(blocker);
    const clash = [...installed, ...added.map((c) => c.id)].find(
      (id) => id !== component.id && component.exclusiveWith.includes(id),
    );
    if (clash !== undefined) {
      throw new ComponentError(
        `${component.id} cannot be added together with ${clash}: both write the same file, so only one can be installed.` +
          (installed.has(clash) ? ` Remove ${clash} first with \`clonk remove ${clash}\`.` : ''),
      );
    }
  }

  const everything = [...installed].flatMap((id) => catalog.get(id) ?? []).concat(added);
  const full = await planInstall(projectRoot, everything);
  const addedIds = new Set(added.map((c) => c.id));
  const changes = full.changes.filter((change) => change.components.some((id) => addedIds.has(id)));

  const stack = added.find((c) => c.kind === 'stack');
  return {
    status: 'ok',
    requested,
    dependencies,
    alreadyInstalled,
    plan: { changes },
    config: stack === undefined ? config : { ...config, stack: stack.name },
    manifest,
  };
}

// ---------------------------------------------------------------- remove

export type RemoveAction =
  /** A whole file clonk installed and you have not changed; it is deleted. */
  | 'delete'
  /** A file you changed; it stays and clonk stops tracking it. */
  | 'keep'
  /** A shared file (settings, .mcp.json, CLAUDE.md, .gitignore); only clonk's entries go. */
  | 'edit'
  /** Tracked but already gone from disk; only the record is dropped. */
  | 'forget';

export interface RemoveItem {
  path: string;
  action: RemoveAction;
  strategy: 'file' | 'json' | 'section';
  /** The components being removed that contributed to this path. */
  components: string[];
  /** Components that still contribute to the path afterwards. */
  remaining: string[];
  /** For `edit`: the new file content, or null when nothing is left and the file is deleted. */
  newContent: string | null;
  /** For `edit`: what clonk still contributes (the new base copy), or null when nothing. */
  artifact: string | null;
  mode?: number | undefined;
}

export interface RemovePlan {
  components: Component[];
  items: RemoveItem[];
  /** Installed components that need one of the removed ones (only set when forced). */
  dependents: { id: string; needs: string[] }[];
  /** The config to record, when removing the stack changes it. */
  config: ProjectConfig | null;
}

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

function isObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Takes what a component contributed out of a JSON value. An entry that also appears in `keep`
 * (what the remaining components contribute) stays. Returns undefined when nothing is left of it.
 * An entry you wrote yourself with the same value as clonk's cannot be told apart and goes too.
 */
export function subtractJson(
  actual: Json,
  fragment: Json,
  keep: Json | undefined,
): Json | undefined {
  if (isObject(fragment) && isObject(actual)) {
    const result: { [key: string]: Json } = { ...actual };
    let changed = false;
    for (const [key, value] of Object.entries(fragment)) {
      const current = actual[key];
      if (current === undefined) continue;
      const kept = isObject(keep) ? keep[key] : undefined;
      const left = subtractJson(current, value, kept);
      if (left === undefined) Reflect.deleteProperty(result, key);
      else result[key] = left;
      if (left === undefined || !jsonEqual(left, current)) changed = true;
    }
    return changed && Object.keys(result).length === 0 ? undefined : result;
  }
  if (Array.isArray(fragment) && Array.isArray(actual)) {
    const keptItems = Array.isArray(keep) ? keep : [];
    const left = actual.filter(
      (item) =>
        !fragment.some((f) => jsonEqual(f, item)) || keptItems.some((k) => jsonEqual(k, item)),
    );
    if (left.length === actual.length) return actual;
    return left.length === 0 ? undefined : left;
  }
  if (jsonEqual(actual, fragment) && !(keep !== undefined && jsonEqual(keep, fragment))) {
    return undefined;
  }
  return actual;
}

/**
 * Plans removing components. Throws ComponentError for a refusal: a name that is not installed,
 * or components that others need (unless `force`).
 */
export async function planRemove(
  projectRoot: string,
  catalog: Catalog,
  queries: readonly string[],
  options: { force?: boolean } = {},
): Promise<({ status: 'ok' } & { plan: RemovePlan }) | Unavailable> {
  const inspected = await inspectProject(projectRoot, catalog);
  if (inspected.status !== 'ok') return inspected;
  const { state } = inspected;
  if (state.unknownComponents.length > 0) {
    throw new ComponentError(
      `These installed components are not part of this clonk version: ${state.unknownComponents.join(', ')}. Run \`clonk upgrade\` or update clonk first.`,
    );
  }
  const installed = installedIdsOf(state.manifest);
  const components = resolveComponents(catalog, queries);
  const missing = components.filter((c) => !installed.has(c.id));
  if (missing.length > 0) {
    throw new ComponentError(`${missing.map((c) => c.id).join(', ')} is not installed.`);
  }
  const removing = new Set(components.map((c) => c.id));

  const dependents = [...installed]
    .filter((id) => !removing.has(id))
    .flatMap((id) => {
      const component = catalog.get(id);
      const needs =
        component === undefined
          ? []
          : dependenciesOf(catalog, component)
              .map((d) => d.id)
              .filter((d) => removing.has(d));
      return needs.length === 0 ? [] : [{ id, needs }];
    });
  if (dependents.length > 0 && options.force !== true) {
    throw new ComponentError(
      dependents.map((d) => `${d.id} needs ${d.needs.join(', ')}.`).join('\n') +
        '\nRemove those first, or pass --force to remove anyway.',
    );
  }

  const remainingComponents = [...installed]
    .filter((id) => !removing.has(id))
    .flatMap((id) => catalog.get(id) ?? []);
  const wanted = await planInstall(projectRoot, remainingComponents);
  const wantedByPath = new Map(wanted.changes.map((c) => [c.path, c]));

  const items: RemoveItem[] = [];
  for (const file of state.files) {
    const gone = file.entry.components.filter((id) => removing.has(id));
    if (gone.length === 0) continue;
    const remaining = file.entry.components.filter((id) => !removing.has(id));
    const base = { path: file.path, strategy: file.entry.strategy, components: gone, remaining };
    const none = { newContent: null, artifact: null };

    if (file.entry.strategy === 'file') {
      const action: RemoveAction =
        file.health === 'missing'
          ? 'forget'
          : file.health === 'clean' || file.health === 'outdated'
            ? 'delete'
            : 'keep';
      items.push({ ...base, action, ...none });
      continue;
    }
    if (file.health === 'missing') {
      items.push({ ...base, action: 'forget', ...none });
      continue;
    }
    const target = await resolveInsideReal(projectRoot, file.path);
    const text = await readIfExists(target);
    if (text === null) {
      items.push({ ...base, action: 'forget', ...none });
      continue;
    }
    const artifact =
      remaining.length === 0 ? null : (wantedByPath.get(file.path)?.artifact ?? null);

    if (file.entry.strategy === 'section') {
      const style = sectionStyleFor(file.path);
      const next =
        artifact === null
          ? removeManagedSection(text, SECTION_ID, style)
          : upsertManagedSection(text, SECTION_ID, artifact, style);
      items.push({
        ...base,
        action: 'edit',
        artifact,
        newContent: next.trim() === '' ? null : next,
      });
      continue;
    }

    let document: Json;
    try {
      document = JSON.parse(text) as Json;
    } catch {
      items.push({ ...base, action: 'keep', ...none });
      continue;
    }
    let keep: Json = {};
    for (const id of remaining) {
      const fragment = catalog.get(id)?.merge[file.path];
      if (fragment !== undefined) keep = mergeJsonAdditive(keep, fragment).value as Json;
    }
    let next: Json | undefined = document;
    for (const component of components) {
      const fragment = component.merge[file.path];
      if (fragment !== undefined && next !== undefined) {
        next = subtractJson(next, fragment, keep);
      }
    }
    items.push({
      ...base,
      action: 'edit',
      artifact,
      newContent:
        next === undefined || (isObject(next) && Object.keys(next).length === 0)
          ? null
          : jsonText(next),
    });
  }

  const stackRemoved = components.some((c) => c.kind === 'stack' && c.name === state.config?.stack);
  const config = state.config !== null && stackRemoved ? { ...state.config, stack: null } : null;
  return { status: 'ok', plan: { components, items, dependents, config } };
}

/** Removes empty directories left behind by a deleted file, never the project root itself. */
async function pruneEmptyDirs(projectRoot: string, path: string): Promise<void> {
  let dir = dirname(path);
  while (dir !== '.' && dir !== '/' && dir !== '') {
    const absolute = join(projectRoot, dir);
    try {
      if ((await readdir(absolute)).length > 0) return;
      await rmdir(absolute);
    } catch {
      return;
    }
    dir = dirname(dir);
  }
}

/** Applies a removal plan after a backup, and rolls everything back if a step fails. */
export async function applyRemove(
  projectRoot: string,
  plan: RemovePlan,
  clonkVersion: string,
): Promise<{ backupId: string }> {
  const loaded = await loadManifest(projectRoot);
  if (loaded.status !== 'ok') throw new InstallError('the install records are not readable', false);
  const manifest = loaded.manifest;

  const touched = [
    ...plan.items.filter((i) => i.action !== 'forget').map((i) => i.path),
    ...plan.items.map((i) => `.clonk/base/${i.path}`),
    '.clonk/manifest.json',
    '.clonk/config.json',
  ];
  const backup = await createBackup(projectRoot, touched, { label: 'remove', clonkVersion });
  try {
    for (const item of plan.items) {
      const target = await resolveInsideReal(projectRoot, item.path);
      const baseCopy = await resolveInsideReal(projectRoot, `.clonk/base/${item.path}`);
      if (item.action === 'delete') {
        await rm(target, { force: true });
        await pruneEmptyDirs(projectRoot, item.path);
      } else if (item.action === 'edit') {
        if (item.newContent === null) {
          await rm(target, { force: true });
          await pruneEmptyDirs(projectRoot, item.path);
        } else {
          await atomicWrite(target, item.newContent);
        }
      }
      const entry = manifest.files[item.path];
      if (item.action === 'edit' && item.artifact !== null && entry !== undefined) {
        await mkdir(dirname(baseCopy), { recursive: true });
        await atomicWrite(baseCopy, item.artifact);
        manifest.files[item.path] = {
          ...entry,
          hash: sha256(item.artifact),
          components: item.remaining,
          templateVersion: clonkVersion,
        };
      } else if (entry !== undefined && item.action !== 'delete' && item.remaining.length > 0) {
        // Shared file that could not be edited: others still contribute, so it stays tracked.
        manifest.files[item.path] = { ...entry, components: item.remaining };
      } else {
        await rm(baseCopy, { force: true });
        await pruneEmptyDirs(projectRoot, `.clonk/base/${item.path}`);
        Reflect.deleteProperty(manifest.files, item.path);
      }
    }
    if (plan.config !== null) await saveProjectConfig(projectRoot, plan.config);
    await saveManifest(projectRoot, manifest);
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
