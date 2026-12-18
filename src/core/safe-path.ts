import { realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';

export class UnsafePathError extends Error {
  constructor(path: string, reason: string) {
    super(`unsafe path '${path}': ${reason}`);
    this.name = 'UnsafePathError';
  }
}

/**
 * Paths stored in the manifest and in backups come from files inside the repository, which may
 * have been edited by anyone. Before clonk reads, writes or deletes anything named by them, they
 * must be plain, normalised, relative POSIX paths that stay inside the project.
 */
export function assertSafeRelativePath(path: string): void {
  if (path === '') throw new UnsafePathError(path, 'empty');
  if (path.includes('\0')) throw new UnsafePathError(path, 'contains a NUL byte');
  if (path.includes('\\')) throw new UnsafePathError(path, 'contains a backslash');
  if (isAbsolute(path) || path.startsWith('/')) throw new UnsafePathError(path, 'is absolute');
  if (posix.normalize(path) !== path) {
    throw new UnsafePathError(path, 'is not normalised (found ., .. or a doubled slash)');
  }
  if (path === '.' || path === '..' || path.startsWith('../') || path.endsWith('/')) {
    throw new UnsafePathError(path, 'escapes the project or names a directory');
  }
}

/** Joins a validated relative path onto the project root. Purely lexical. */
export function resolveInside(root: string, relativePath: string): string {
  assertSafeRelativePath(relativePath);
  return join(root, ...relativePath.split('/'));
}

async function nearestExistingAncestor(path: string): Promise<string> {
  let current = path;
  for (;;) {
    try {
      return await realpath(current);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
}

/**
 * Like resolveInside, but also follows symlinks: a repository containing `.claude -> /etc` must not
 * be able to make clonk write outside the project. The deepest existing ancestor is resolved and
 * must still be inside the real project root.
 */
export async function resolveInsideReal(root: string, relativePath: string): Promise<string> {
  const target = resolveInside(root, relativePath);
  // A root that does not exist yet (a fresh ~/.claude) is checked through its nearest existing ancestor.
  const realRoot = await nearestExistingAncestor(resolve(root));
  const realAncestor = await nearestExistingAncestor(target);
  const rel = relative(realRoot, realAncestor);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new UnsafePathError(relativePath, 'resolves outside the project through a symlink');
  }
  return target;
}
