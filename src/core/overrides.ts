import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertSafeRelativePath } from './safe-path.js';
import { clonkDir } from './paths.js';

/**
 * Repo-specific exceptions that the team commits in `.clonk/overrides.json`.
 * Only `pinned` exists so far: paths `clonk upgrade` must never touch.
 */
export interface Overrides {
  pinned: string[];
}

export function overridesPath(projectRoot: string): string {
  return join(clonkDir(projectRoot), 'overrides.json');
}

export class OverridesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OverridesError';
  }
}

/** Reads the overrides file; a missing file means no overrides. A malformed one is an error. */
export async function loadOverrides(projectRoot: string): Promise<Overrides> {
  let raw: string;
  try {
    raw = await readFile(overridesPath(projectRoot), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { pinned: [] };
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new OverridesError(
      `.clonk/overrides.json is not valid JSON: ${(error as Error).message}`,
    );
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new OverridesError('.clonk/overrides.json must be a JSON object');
  }
  const record = json as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter((k) => k !== 'pinned');
  if (unknownKeys.length > 0) {
    throw new OverridesError(`.clonk/overrides.json has unknown keys: ${unknownKeys.join(', ')}`);
  }
  const pinned = record['pinned'] ?? [];
  if (!Array.isArray(pinned) || !pinned.every((p): p is string => typeof p === 'string')) {
    throw new OverridesError('"pinned" in .clonk/overrides.json must be a list of paths');
  }
  for (const path of pinned) {
    try {
      assertSafeRelativePath(path);
    } catch (error) {
      throw new OverridesError(`pinned path '${path}' is not allowed: ${(error as Error).message}`);
    }
  }
  return { pinned: [...pinned].sort() };
}
