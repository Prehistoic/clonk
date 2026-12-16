import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadProjectConfig, saveProjectConfig } from '../src/core/config.js';
import { detectProject, scmFromRemoteUrl } from '../src/core/detect.js';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'clonk-detect-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function git(config: string, head = 'ref: refs/heads/main\n'): void {
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git', 'config'), config);
  writeFileSync(join(root, '.git', 'HEAD'), head);
}

describe('scmFromRemoteUrl', () => {
  it.each([
    ['https://github.com/acme/app.git', 'github'],
    ['git@github.com:acme/app.git', 'github'],
    ['ssh://git@github.com/acme/app.git', 'github'],
    ['https://gitlab.com/acme/app.git', 'gitlab'],
    ['git@gitlab.example.org:grp/app.git', 'gitlab'],
    ['https://user:token@gitlab.com/acme/app.git', 'gitlab'],
    ['https://bitbucket.org/acme/app.git', null],
    ['https://evil.example/github.com/acme/app.git', null],
    ['https://notgithub.com/acme/app.git', null],
    ['', null],
  ])('%s -> %s', (url, expected) => {
    expect(scmFromRemoteUrl(url)).toBe(expected);
  });
});

describe('detectProject', () => {
  it('reports an empty directory', async () => {
    expect(await detectProject(root)).toEqual({
      stacks: [],
      scm: null,
      isGitRepo: false,
      branch: null,
      hasClaudeDir: false,
      hasClaudeMd: false,
    });
  });

  it('detects stacks from marker files', async () => {
    writeFileSync(join(root, 'pyproject.toml'), '');
    writeFileSync(join(root, 'go.mod'), '');
    expect((await detectProject(root)).stacks).toEqual(['python', 'go']);
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(join(root, 'Cargo.toml'), '');
    expect((await detectProject(root)).stacks).toEqual(['python', 'typescript', 'go', 'rust']);
  });

  it('reads host and branch from .git without running git', async () => {
    git(
      '[remote "origin"]\n\turl = git@github.com:acme/app.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n',
      'ref: refs/heads/feature/x\n',
    );
    const found = await detectProject(root);
    expect(found).toMatchObject({ isGitRepo: true, scm: 'github', branch: 'feature/x' });
  });

  it('uses the origin remote, not other remotes', async () => {
    git(
      '[remote "upstream"]\n\turl = https://github.com/a/b.git\n[remote "origin"]\n\turl = https://gitlab.com/a/b.git\n',
    );
    expect((await detectProject(root)).scm).toBe('gitlab');
  });

  it('handles a repository with no remote and a detached HEAD', async () => {
    git('[core]\n\tbare = false\n', '0123456789abcdef\n');
    expect(await detectProject(root)).toMatchObject({ isGitRepo: true, scm: null, branch: null });
  });

  it('notices existing Claude files', async () => {
    mkdirSync(join(root, '.claude'));
    writeFileSync(join(root, 'CLAUDE.md'), '# x');
    expect(await detectProject(root)).toMatchObject({ hasClaudeDir: true, hasClaudeMd: true });
  });
});

describe('project config', () => {
  const config = {
    schemaVersion: 1,
    preset: 'default',
    scm: 'gitlab',
    stack: null,
    profile: 'strict',
  } as const;

  it('round trips', async () => {
    await saveProjectConfig(root, config);
    expect(await loadProjectConfig(root)).toEqual({ status: 'ok', config });
  });

  it('reports missing and corrupt configs', async () => {
    expect(await loadProjectConfig(root)).toEqual({ status: 'missing' });
    mkdirSync(join(root, '.clonk'));
    writeFileSync(join(root, '.clonk', 'config.json'), '{oops');
    expect((await loadProjectConfig(root)).status).toBe('corrupt');
    writeFileSync(
      join(root, '.clonk', 'config.json'),
      JSON.stringify({ ...config, preset: 'huge' }),
    );
    expect(await loadProjectConfig(root)).toEqual({ status: 'corrupt', reason: 'invalid preset' });
  });
});
