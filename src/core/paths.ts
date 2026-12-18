import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export type Env = Record<string, string | undefined>;

/** XDG says relative paths in these variables must be ignored. */
function xdg(value: string | undefined, fallback: string): string {
  return value !== undefined && isAbsolute(value) ? value : fallback;
}

/** Where clonk keeps disposable data such as the update-check cache. */
export function cacheDir(env: Env = process.env, home: string = homedir()): string {
  return join(xdg(env['XDG_CACHE_HOME'], join(home, '.cache')), 'clonk');
}

/** Where clonk keeps the user's own settings. */
export function configDir(env: Env = process.env, home: string = homedir()): string {
  return join(xdg(env['XDG_CONFIG_HOME'], join(home, '.config')), 'clonk');
}

/** Where the installer puts clonk itself (same rules as install.sh). */
export function installDir(env: Env = process.env, home: string = homedir()): string {
  const override = env['CLONK_HOME'];
  if (override !== undefined && override !== '') return override;
  return join(xdg(env['XDG_DATA_HOME'], join(home, '.local', 'share')), 'clonk');
}

/** Where tools that clonk downloads are put, and where user-level binaries usually live. */
export function localBinDir(home: string = homedir()): string {
  return join(home, '.local', 'bin');
}

/** `localBinDir` as shown to the user. */
export const LOCAL_BIN_LABEL = '~/.local/bin';

/** Directory holding clonk's own state inside a scaffolded project. */
export function clonkDir(projectRoot: string): string {
  return join(projectRoot, '.clonk');
}

export function manifestPath(projectRoot: string): string {
  return join(clonkDir(projectRoot), 'manifest.json');
}

/** Copies of every file as clonk installed it: the "base" of the three-way merge on upgrade. */
export function baseDir(projectRoot: string): string {
  return join(clonkDir(projectRoot), 'base');
}

export function backupsDir(projectRoot: string): string {
  return join(clonkDir(projectRoot), 'backups');
}

/** The bundled templates. Sits at the package root, one level above both src/ and dist/. */
export function templatesDir(): string {
  return fileURLToPath(new URL('../../templates/', import.meta.url));
}
