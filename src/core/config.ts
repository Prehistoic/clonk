import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicWrite } from './fs-util.js';
import { clonkDir } from './paths.js';
import type { Preset } from './catalog.js';

export const CONFIG_SCHEMA_VERSION = 1;
export const SCM_HOSTS = ['github', 'gitlab', 'none'] as const;
export type ScmHost = (typeof SCM_HOSTS)[number];
export const PROFILES = ['minimal', 'standard', 'strict'] as const;
export type Profile = (typeof PROFILES)[number];

export interface ProjectConfig {
  schemaVersion: typeof CONFIG_SCHEMA_VERSION;
  preset: Preset;
  scm: ScmHost;
  stack: string | null;
  profile: Profile;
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
  const { schemaVersion, preset, scm, stack, profile } = json as Record<string, unknown>;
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
  if (typeof profile !== 'string' || !(PROFILES as readonly string[]).includes(profile)) {
    return { status: 'corrupt', reason: 'invalid profile' };
  }
  return {
    status: 'ok',
    config: {
      schemaVersion: CONFIG_SCHEMA_VERSION,
      preset: preset as Preset,
      scm: scm as ScmHost,
      stack,
      profile: profile as Profile,
    },
  };
}

export const PROFILE_SUMMARIES: Record<Profile, string> = {
  minimal: 'formatting and secret-file guards only; suited to adopting clonk in an older codebase',
  standard: 'adds a secrets scan before commits; missing security tools only warn',
  strict:
    'adds static analysis and dependency audit before commits; a missing security tool blocks',
};
