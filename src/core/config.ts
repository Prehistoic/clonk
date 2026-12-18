import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicWrite } from './fs-util.js';
import { clonkDir } from './paths.js';
import type { Preset } from './catalog.js';

export const CONFIG_SCHEMA_VERSION = 1;
export const SCM_HOSTS = ['github', 'gitlab', 'none'] as const;
export type ScmHost = (typeof SCM_HOSTS)[number];
/** `main`: feature to main. `release`: feature to release/<version> to main. */
export const GIT_FLOWS = ['main', 'release'] as const;
export type GitFlow = (typeof GIT_FLOWS)[number];
/** The rule component that explains each flow; init installs the one matching the answer. */
export const FLOW_RULES: Record<GitFlow, string> = {
  main: 'rule/basic-gitflow',
  release: 'rule/gitflow',
};

/** The Renovate configuration for each flow; both write renovate.json, so only one is offered. */
export const FLOW_RENOVATE: Record<GitFlow, string> = {
  main: 'repo-file/renovate',
  release: 'repo-file/renovate-release',
};

/**
 * The package managers a stack can use, the first being the default. Stacks with a single way to
 * install their tools are not listed.
 */
export const PACKAGE_MANAGERS: Record<string, readonly string[]> = {
  python: ['uv', 'pip', 'poetry'],
};

export interface ProjectConfig {
  schemaVersion: typeof CONFIG_SCHEMA_VERSION;
  preset: Preset;
  scm: ScmHost;
  stack: string | null;
  gitFlow: GitFlow;
  /** The package manager the stack's tools are installed with; absent means detect it. */
  packageManager?: string;
}

export function configPath(projectRoot: string): string {
  return join(clonkDir(projectRoot), 'config.json');
}

export async function saveProjectConfig(projectRoot: string, config: ProjectConfig): Promise<void> {
  await atomicWrite(configPath(projectRoot), `${JSON.stringify(config, null, 2)}\n`);
}

export type ConfigLoad =
  | { status: 'ok'; config: ProjectConfig }
  | { status: 'missing' }
  | { status: 'corrupt'; reason: string };

export async function loadProjectConfig(projectRoot: string): Promise<ConfigLoad> {
  let raw: string;
  try {
    raw = await readFile(configPath(projectRoot), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'missing' };
    return { status: 'corrupt', reason: (error as Error).message };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    return { status: 'corrupt', reason: `not valid JSON: ${(error as Error).message}` };
  }
  if (typeof json !== 'object' || json === null)
    return { status: 'corrupt', reason: 'not an object' };
  // Configs written before 1.1 may still carry a `profile` field; it is ignored.
  const { schemaVersion, preset, scm, stack, gitFlow, packageManager } = json as Record<
    string,
    unknown
  >;
  if (schemaVersion !== CONFIG_SCHEMA_VERSION) {
    return { status: 'corrupt', reason: `unsupported schema version ${String(schemaVersion)}` };
  }
  if (typeof preset !== 'string' || !['minimal', 'default', 'custom'].includes(preset)) {
    return { status: 'corrupt', reason: 'invalid preset' };
  }
  if (typeof scm !== 'string' || !(SCM_HOSTS as readonly string[]).includes(scm)) {
    return { status: 'corrupt', reason: 'invalid scm' };
  }
  if (stack !== null && typeof stack !== 'string')
    return { status: 'corrupt', reason: 'invalid stack' };
  if (typeof gitFlow !== 'string' || !(GIT_FLOWS as readonly string[]).includes(gitFlow)) {
    return { status: 'corrupt', reason: 'invalid gitFlow' };
  }
  if (
    packageManager !== undefined &&
    !Object.values(PACKAGE_MANAGERS).some((managers) => managers.includes(packageManager as string))
  ) {
    return { status: 'corrupt', reason: 'invalid packageManager' };
  }
  return {
    status: 'ok',
    config: {
      schemaVersion: CONFIG_SCHEMA_VERSION,
      preset: preset as Preset,
      scm: scm as ScmHost,
      stack,
      gitFlow: gitFlow as GitFlow,
      ...(packageManager === undefined ? {} : { packageManager: packageManager as string }),
    },
  };
}
