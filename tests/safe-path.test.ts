import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertSafeRelativePath,
  resolveInside,
  resolveInsideReal,
  UnsafePathError,
} from '../src/core/safe-path.js';

let dir: string;
let root: string;
let outside: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-path-'));
  root = join(dir, 'project');
  outside = join(dir, 'outside');
  mkdirSync(root);
  mkdirSync(outside);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('assertSafeRelativePath', () => {
  it('accepts normal project paths', () => {
    for (const ok of [
      'CLAUDE.md',
      '.claude/settings.json',
      '.claude/hooks/run-tool.sh',
      'a/b/c.txt',
    ]) {
      expect(() => assertSafeRelativePath(ok)).not.toThrow();
    }
  });

  it.each([
    ['', 'empty'],
    ['/etc/passwd', 'absolute'],
    ['../x', 'parent'],
    ['a/../../x', 'parent in the middle'],
    ['a/./b', 'dot segment'],
    ['a//b', 'doubled slash'],
    ['a\\b', 'backslash'],
    ['a\0b', 'NUL'],
    ['.', 'dot'],
    ['..', 'dotdot'],
    ['dir/', 'trailing slash'],
  ])('rejects %j (%s)', (path) => {
    expect(() => assertSafeRelativePath(path)).toThrow(UnsafePathError);
  });
});

describe('resolveInside', () => {
  it('joins onto the root', () => {
    expect(resolveInside('/p', '.claude/settings.json')).toBe('/p/.claude/settings.json');
  });

  it('refuses traversal', () => {
    expect(() => resolveInside('/p', '../etc/passwd')).toThrow(UnsafePathError);
  });
});

describe('resolveInsideReal', () => {
  it('allows a path that does not exist yet inside the project', async () => {
    await expect(resolveInsideReal(root, '.claude/new/file.md')).resolves.toBe(
      join(root, '.claude', 'new', 'file.md'),
    );
  });

  it('allows a root that does not exist yet, such as a fresh user config folder', async () => {
    const missing = join(dir, 'not-created-yet');
    await expect(resolveInsideReal(missing, 'settings.json')).resolves.toBe(
      join(missing, 'settings.json'),
    );
  });

  it('refuses a directory symlink that points outside the project', async () => {
    symlinkSync(outside, join(root, '.claude'));
    await expect(resolveInsideReal(root, '.claude/settings.json')).rejects.toThrow(
      /outside the project/,
    );
  });

  it('allows a symlink that stays inside the project', async () => {
    mkdirSync(join(root, 'real'));
    symlinkSync(join(root, 'real'), join(root, 'alias'));
    await expect(resolveInsideReal(root, 'alias/file.txt')).resolves.toBe(
      join(root, 'alias', 'file.txt'),
    );
  });
});
