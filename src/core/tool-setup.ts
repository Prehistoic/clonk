import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type DownloadDeps, installDownload } from './download.js';
import {
  type InstallStep,
  type ToolPlan,
  fileDeclarations,
  findMissing,
  manifestFiles,
  resolveTools,
} from './tool-plan.js';
import { type Download, type Exec, type Tool, type Toolchain, runInstall } from './toolchain.js';

/**
 * Setting up a stack's tools happens in two stages around the install transaction:
 *
 * 1. `planToolSetup` (before): resolves the tools against the project and says which dependency
 *    lines clonk writes, so `planInstall` can write them with everything else.
 * 2. `planToolInstall` and `applyToolInstall` (after): check which tools are missing and run the
 *    install commands. A failure here is reported, never thrown, and never undoes the setup.
 *
 * The commands only print what these return.
 */
export interface ToolSetup {
  tools: ToolPlan[];
  /** Lines clonk adds to dependency files, by file: the input of `planInstall`. */
  declarations: Map<string, string[]>;
}

export async function planToolSetup(toolchain: Toolchain | null, root: string): Promise<ToolSetup> {
  const tools = toolchain === null ? [] : await resolveTools(toolchain, root);
  return { tools, declarations: fileDeclarations(tools) };
}

/** A dependency file the install command writes (`npm install`, `uv add`, `go get`), not clonk. */
export interface ExternalManifest {
  path: string;
  exists: boolean;
}

/**
 * The files the install commands will add the stack's tools to. A path that is part of the
 * install plan (rust-toolchain.toml is a template file) is not listed twice.
 */
export function externalManifests(
  setup: ToolSetup,
  root: string,
  planned: ReadonlySet<string>,
): ExternalManifest[] {
  return manifestFiles(setup.tools)
    .filter(({ file, writtenByClonk }) => !writtenByClonk && !planned.has(file))
    .map(({ file }) => ({ path: file, exists: existsSync(join(root, file)) }));
}

export interface ToolInstallPlan {
  /** Tools the stack needs that are not installed here and have no install command. */
  manual: Tool[];
  commands: InstallStep[];
  downloads: { id: string; download: Download }[];
  /** One line per command and download, for the question the user answers first. */
  preview: string[];
  /** True when there is nothing to install and nothing for the user to do by hand. */
  nothingToDo: boolean;
}

/** Where downloaded tools are put, as shown to the user. */
const DOWNLOAD_DIR_LABEL = '~/.local/bin';

/** Checks which tools are missing or undeclared and plans the commands that fix both. */
export async function planToolInstall(
  setup: ToolSetup,
  root: string,
  exec?: Exec,
): Promise<ToolInstallPlan> {
  const { missing, commands } = await findMissing(setup.tools, root, exec);
  const downloads = missing.flatMap(({ tool, recipe }) =>
    recipe?.download == null ? [] : [{ id: tool.id, download: recipe.download }],
  );
  return {
    manual: missing.filter((plan) => plan.recipe === null).map((plan) => plan.tool),
    commands,
    downloads,
    preview: [
      ...commands.map((c) => `  ${c.command.join(' ')}`),
      ...downloads.map((d) => `  download ${d.id} (SHA-256 checked) into ${DOWNLOAD_DIR_LABEL}`),
    ],
    nothingToDo: missing.length === 0 && commands.length === 0,
  };
}

export interface StepResult {
  ok: boolean;
  /** Why it failed, in words for the user; empty when it worked. */
  failure: string;
}

export interface ToolInstallProgress {
  level: 'info' | 'warn';
  text: string;
}

/**
 * Runs the planned commands, then the downloads, in order. Progress is reported as it happens, so
 * a long install is not silent.
 */
export async function applyToolInstall(
  plan: ToolInstallPlan,
  root: string,
  deps: { exec?: Exec; download?: DownloadDeps } = {},
  report: (progress: ToolInstallProgress) => void = () => undefined,
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const { command, tools } of plan.commands) {
    report({
      level: 'info',
      text:
        tools.length === 0
          ? `Running ${command.join(' ')}`
          : `Installing ${tools.join(', ')}: ${command.join(' ')}`,
    });
    const result = await runInstall(command, tools, root, deps.exec);
    results.push({
      ok: result.ok,
      failure: result.ok ? '' : `${command.join(' ')} failed: ${result.detail}`,
    });
    if (!result.ok) report({ level: 'warn', text: results.at(-1)?.failure ?? '' });
  }
  for (const { id, download } of plan.downloads) {
    report({ level: 'info', text: `Downloading ${id}` });
    const result = await installDownload(download, {
      ...(deps.exec === undefined ? {} : { exec: deps.exec }),
      ...deps.download,
    });
    const failure = result.ok ? '' : `${id} was not installed: ${result.detail}`;
    results.push({ ok: result.ok, failure });
    if (!result.ok) report({ level: 'warn', text: failure });
  }
  return results;
}
