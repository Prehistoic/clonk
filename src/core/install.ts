import { mkdir, readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { createBackup, restoreBackup } from './backup.js';
import type { Component } from './catalog.js';
import { type ProjectConfig, saveProjectConfig } from './config.js';
import { atomicWrite } from './fs-util.js';
import { sha256 } from './hash.js';
import { addLines } from './manifests.js';
import {
  emptyManifest,
  loadManifest,
  type Manifest,
  saveManifest,
  type Strategy,
} from './manifest.js';
import { type Json, mergeJsonAdditive, readManagedSection, upsertManagedSection } from './merge.js';
import { resolveInsideReal } from './safe-path.js';
import { fileDeclarations, type Toolchain } from './toolchain.js';

/** The id of the one clonk-managed section in CLAUDE.md and .gitignore. */
export const SECTION_ID = 'clonk';

/** Which comment style marks the managed section in a file. */
export function sectionStyleFor(path: string): 'html' | 'hash' {
  return path === '.gitignore' ? 'hash' : 'html';
}

export type ChangeAction =
  /** The path does not exist yet. */
  | 'create'
  /** The path exists and clonk adds to it without removing anything. */
  | 'update'
  /** The path already holds exactly what clonk would write. */
  | 'unchanged'
  /** The path exists with different content and clonk will not overwrite it unless told to. */
  | 'conflict';

/**
 * How a planned change is written. `lines` adds lines to a dependency file the user owns
 * (`requirements-dev.txt`); it is part of the transaction, but not tracked in the manifest.
 */
export type ChangeStrategy = Strategy | 'lines';

export interface PlannedChange {
  path: string;
  strategy: ChangeStrategy;
  components: string[];
  action: ChangeAction;
  /** What clonk contributes: file content, the JSON document, or the section body. */
  artifact: string;
  /** The complete new content of the file. */
  newContent: string;
  oldContent: string | null;
  mode: number | undefined;
  /** JSON paths where the existing file has a different value that was kept. */
  keptDifferences: string[];
  /** Why a change is a conflict, in words for the user. */
  reason?: string;
}

export interface InstallPlan {
  changes: PlannedChange[];
}

export class InstallError extends Error {
  constructor(
    message: string,
    public readonly rolledBack: boolean,
  ) {
    super(message);
    this.name = 'InstallError';
  }
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function byId(a: Component, b: Component): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function jsonText(value: Json | undefined): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Plans what installing the given components would do. Reads the project, writes nothing. */
export async function planInstall(
  projectRoot: string,
  selected: readonly Component[],
  options: { heading?: string | null; toolchain?: Toolchain | null } = {},
): Promise<InstallPlan> {
  const components = [...selected].sort(byId);
  const changes: PlannedChange[] = [];

  for (const component of components) {
    const clash = components.find((o) => component.exclusiveWith.includes(o.id));
    if (clash !== undefined) {
      throw new InstallError(`${component.id} and ${clash.id} cannot be installed together`, false);
    }
  }

  // Whole files: one owner each.
  for (const component of components) {
    for (const file of component.files) {
      const target = await resolveInsideReal(projectRoot, file.path);
      const old = await readIfExists(target);
      changes.push({
        path: file.path,
        strategy: 'file',
        components: [component.id],
        action: old === null ? 'create' : old === file.content ? 'unchanged' : 'conflict',
        artifact: file.content,
        newContent: file.content,
        oldContent: old,
        mode: file.executable ? 0o755 : undefined,
        keptDifferences: [],
        ...(old !== null && old !== file.content
          ? { reason: 'the file already exists with different content' }
          : {}),
      });
    }
  }

  // Shared JSON files: every component's fragment, folded together, then merged into what exists.
  const jsonPaths = [...new Set(components.flatMap((c) => Object.keys(c.merge)))].sort();
  for (const path of jsonPaths) {
    const contributing = components.filter((c) => path in c.merge);
    let desired: Json = {};
    for (const component of contributing) {
      desired = mergeJsonAdditive(desired, component.merge[path] as Json).value as Json;
    }
    const artifact = jsonText(desired);
    const target = await resolveInsideReal(projectRoot, path);
    const old = await readIfExists(target);

    let newContent = artifact;
    let action: ChangeAction = 'create';
    let keptDifferences: string[] = [];
    let reason: string | undefined;
    if (old !== null) {
      let existing: Json | undefined;
      try {
        existing = JSON.parse(old) as Json;
      } catch {
        existing = undefined;
      }
      if (existing === undefined || typeof existing !== 'object' || existing === null) {
        action = 'conflict';
        reason = 'the file exists but is not a JSON object, so it cannot be merged';
      } else {
        const merged = mergeJsonAdditive(existing, desired);
        newContent = jsonText(merged.value);
        keptDifferences = merged.conflicts;
        action = jsonText(existing) === newContent ? 'unchanged' : 'update';
      }
    }
    changes.push({
      path,
      strategy: 'json',
      components: contributing.map((c) => c.id),
      action,
      artifact,
      newContent,
      oldContent: old,
      mode: undefined,
      keptDifferences,
      ...(reason === undefined ? {} : { reason }),
    });
  }

  // CLAUDE.md and .gitignore: one managed section each, rest of the file untouched.
  const claudeParts = components.filter((c) => c.claudeMd !== null);
  if (claudeParts.length > 0) {
    const body = claudeParts.map((c) => c.claudeMd as string).join('\n\n');
    changes.push(
      await sectionChange(projectRoot, 'CLAUDE.md', 'html', body, claudeParts, (content) => {
        if (content !== null) return content;
        const heading = options.heading === undefined ? basename(projectRoot) : options.heading;
        return heading === null ? '' : `# ${heading}\n\n`;
      }),
    );
  }
  const ignoreParts = components.filter((c) => c.gitignore.length > 0);
  if (ignoreParts.length > 0) {
    const lines = [...new Set(ignoreParts.flatMap((c) => c.gitignore))];
    changes.push(
      await sectionChange(
        projectRoot,
        '.gitignore',
        'hash',
        lines.join('\n'),
        ignoreParts,
        (c) => c ?? '',
      ),
    );
  }

  // Dependency files clonk writes for the stack's tools: only when a line is missing.
  if (options.toolchain !== undefined && options.toolchain !== null) {
    for (const [path, lines] of await fileDeclarations(options.toolchain, projectRoot)) {
      const target = await resolveInsideReal(projectRoot, path);
      const old = await readIfExists(target);
      const newContent = addLines(old, lines);
      if (newContent === null) continue;
      changes.push({
        path,
        strategy: 'lines',
        components: [],
        action: old === null ? 'create' : 'update',
        artifact: lines.join('\n'),
        newContent,
        oldContent: old,
        mode: undefined,
        keptDifferences: [],
      });
    }
  }

  changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { changes };
}

async function sectionChange(
  projectRoot: string,
  path: string,
  style: 'html' | 'hash',
  body: string,
  contributors: readonly Component[],
  startingContent: (existing: string | null) => string,
): Promise<PlannedChange> {
  const target = await resolveInsideReal(projectRoot, path);
  const old = await readIfExists(target);
  const base = startingContent(old);
  const newContent = upsertManagedSection(base, SECTION_ID, body, style);
  const current = old === null ? null : readManagedSection(old, SECTION_ID, style);
  return {
    path,
    strategy: 'section',
    components: contributors.map((c) => c.id),
    action:
      old === null ? 'create' : current === body && old === newContent ? 'unchanged' : 'update',
    artifact: body,
    newContent,
    oldContent: old,
    mode: undefined,
    keptDifferences: [],
  };
}

export interface ApplyOptions {
  clonkVersion: string;
  config: ProjectConfig;
  /** Conflicting paths the user agreed to overwrite. Every other conflict is left alone. */
  overwrite?: ReadonlySet<string>;
}

export interface ApplyResult {
  backupId: string;
  written: string[];
  adopted: string[];
  skipped: string[];
}

function isActive(change: PlannedChange, overwrite: ReadonlySet<string>): boolean {
  if (change.action === 'create' || change.action === 'update') return true;
  return change.action === 'conflict' && overwrite.has(change.path);
}

/**
 * Applies a plan: backs up everything it will touch, writes the files, records the manifest, and
 * rolls everything back if any step fails.
 */
export async function applyInstall(
  projectRoot: string,
  plan: InstallPlan,
  options: ApplyOptions,
): Promise<ApplyResult> {
  const overwrite = options.overwrite ?? new Set<string>();
  const active = plan.changes.filter((c) => isActive(c, overwrite));
  const adopted = plan.changes.filter((c) => c.action === 'unchanged');
  // Dependency lines are the project's own file: written and backed up, but not tracked.
  const tracked = [...active, ...adopted].flatMap((c) =>
    c.strategy === 'lines' ? [] : [{ ...c, strategy: c.strategy }],
  );

  const touched = [
    ...active.map((c) => c.path),
    ...tracked.map((c) => `.clonk/base/${c.path}`),
    '.clonk/manifest.json',
    '.clonk/config.json',
  ];
  const backup = await createBackup(projectRoot, touched, {
    label: 'init',
    clonkVersion: options.clonkVersion,
  });

  try {
    for (const change of active) {
      const target = await resolveInsideReal(projectRoot, change.path);
      await atomicWrite(target, change.newContent, change.mode);
    }

    const manifest: Manifest = emptyManifest(options.clonkVersion);
    for (const change of tracked) {
      const target = await resolveInsideReal(projectRoot, `.clonk/base/${change.path}`);
      await mkdir(dirname(target), { recursive: true });
      await atomicWrite(target, change.artifact);
      manifest.files[change.path] = {
        hash: sha256(change.artifact),
        strategy: change.strategy,
        components: change.components,
        templateVersion: options.clonkVersion,
        ...(change.mode === undefined ? {} : { mode: change.mode }),
      };
    }
    await saveProjectConfig(projectRoot, options.config);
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
    written: active.map((c) => c.path),
    adopted: adopted.map((c) => c.path),
    skipped: plan.changes
      .filter((c) => !isActive(c, overwrite) && c.action === 'conflict')
      .map((c) => c.path),
  };
}

/** True when the project already has a clonk manifest, so `init` must not run again. */
export async function isInitialised(projectRoot: string): Promise<boolean> {
  return (await loadManifest(projectRoot)).status !== 'missing';
}
