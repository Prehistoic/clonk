import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { configDir, type Env } from './paths.js';

export interface UserConfig {
  /** Set to false to turn the "new version available" notice off. */
  updateCheck: boolean;
}

const DEFAULTS: UserConfig = { updateCheck: true };

/**
 * Reads ~/.config/clonk/config.json. A missing, unreadable or malformed file yields the
 * defaults: this file only holds optional preferences, and a notifier must never fail a command.
 */
export async function readUserConfig(env: Env = process.env): Promise<UserConfig> {
  let raw: string;
  try {
    raw = await readFile(join(configDir(env), 'config.json'), 'utf8');
  } catch {
    return DEFAULTS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && 'updateCheck' in parsed) {
      const value = (parsed as { updateCheck: unknown }).updateCheck;
      if (typeof value === 'boolean') return { updateCheck: value };
    }
  } catch {
    // malformed JSON: fall through to the defaults
  }
  return DEFAULTS;
}
