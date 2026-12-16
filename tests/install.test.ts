import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const INSTALL_SH = resolve(import.meta.dirname, '..', 'install.sh');
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

let sandbox: string;
let home: string;
let releases: string;

beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'clonk-install-'));
  home = join(sandbox, 'home');
  releases = join(sandbox, 'releases');
  mkdirSync(home);
  mkdirSync(releases);
});

afterEach(() => {
  // Undo any chmod from a test so the sandbox can be removed.
  spawnSync('chmod', ['-R', 'u+rwx', sandbox]);
  rmSync(sandbox, { recursive: true, force: true });
});

/** Creates a fake release whose `clonk --version` prints the given version. */
function makeRelease(version: string): string {
  const name = `clonk-${version}`;
  const stage = join(sandbox, `stage-${version}`, name);
  mkdirSync(join(stage, 'dist'), { recursive: true });
  const cli = join(stage, 'dist', 'cli.js');
  writeFileSync(cli, `#!/usr/bin/env node\nconsole.log('${version}');\n`);
  chmodSync(cli, 0o755);
  writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'clonk', version }));

  const dir = join(releases, `v${version}`);
  mkdirSync(dir);
  const tarball = join(dir, `${name}.tar.gz`);
  const tar = spawnSync('tar', ['-czf', tarball, '-C', join(sandbox, `stage-${version}`), name]);
  expect(tar.status).toBe(0);
  const hash = createHash('sha256').update(readFileSync(tarball)).digest('hex');
  writeFileSync(join(dir, 'checksums.txt'), `${hash}  ${name}.tar.gz\n`);
  return tarball;
}

interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
}

function install(version: string, extraEnv: Record<string, string> = {}): Result {
  const result = spawnSync('/bin/bash', [INSTALL_SH], {
    encoding: 'utf8',
    env: {
      HOME: home,
      PATH: process.env.PATH ?? '',
      CLONK_VERSION: version,
      CLONK_BASE_URL: `file://${releases}`,
      ...extraEnv,
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function installedVersion(): string {
  const result = spawnSync(join(home, '.local', 'bin', 'clonk'), ['--version'], {
    encoding: 'utf8',
  });
  return result.stdout.trim();
}

describe('install.sh', () => {
  it('installs a release and links clonk into ~/.local/bin', () => {
    makeRelease('1.0.0');
    const result = install('1.0.0');
    expect(result.status).toBe(0);
    expect(installedVersion()).toBe('1.0.0');
  });

  it('accepts a version with a leading v', () => {
    makeRelease('1.0.0');
    expect(install('v1.0.0').status).toBe(0);
    expect(installedVersion()).toBe('1.0.0');
  });

  it('is idempotent when re-run with the same version', () => {
    makeRelease('1.0.0');
    expect(install('1.0.0').status).toBe(0);
    expect(install('1.0.0').status).toBe(0);
    expect(installedVersion()).toBe('1.0.0');
  });

  it('upgrades in place and keeps only the previous version', () => {
    makeRelease('1.0.0');
    makeRelease('1.1.0');
    makeRelease('1.2.0');
    expect(install('1.0.0').status).toBe(0);
    expect(install('1.1.0').status).toBe(0);
    expect(installedVersion()).toBe('1.1.0');
    expect(install('1.2.0').status).toBe(0);
    expect(installedVersion()).toBe('1.2.0');
    const versions = readdirSync(join(home, '.local', 'share', 'clonk', 'versions')).sort();
    expect(versions).toEqual(['1.1.0', '1.2.0']);
  });

  it('rejects a tampered tarball and leaves the existing install intact', () => {
    makeRelease('1.0.0');
    const tarball = makeRelease('1.1.0');
    expect(install('1.0.0').status).toBe(0);

    appendFileSync(tarball, 'tampered');
    const result = install('1.1.0');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('checksum verification failed');
    expect(installedVersion()).toBe('1.0.0');
  });

  it('fails clearly and keeps the existing install when the download fails', () => {
    makeRelease('1.0.0');
    expect(install('1.0.0').status).toBe(0);

    const result = install('8.8.8'); // no such release
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('download failed');
    expect(installedVersion()).toBe('1.0.0');
  });

  it('refuses a malformed version', () => {
    const result = install('1.0.0/../../evil');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('invalid version');
  });

  it('fails clearly when Node is too old', () => {
    makeRelease('1.0.0');
    const stubs = join(sandbox, 'stubs');
    mkdirSync(stubs);
    const node = join(stubs, 'node');
    writeFileSync(node, '#!/bin/sh\necho 18\n');
    chmodSync(node, 0o755);

    const result = install('1.0.0', { PATH: `${stubs}:${process.env.PATH ?? ''}` });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Node.js 20 or newer is required');
    expect(existsSync(join(home, '.local', 'bin', 'clonk'))).toBe(false);
  });

  it('fails clearly when Node is missing', () => {
    makeRelease('1.0.0');
    const bin = join(sandbox, 'bin');
    mkdirSync(bin);
    for (const tool of ['curl', 'tar', 'sha256sum']) {
      const found = spawnSync('which', [tool], { encoding: 'utf8' }).stdout.trim();
      symlinkSync(found, join(bin, tool));
    }

    const result = install('1.0.0', { PATH: bin });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('node was not found');
  });

  it.skipIf(isRoot)('fails clearly when the target directory is read-only', () => {
    makeRelease('1.0.0');
    const share = join(home, '.local', 'share');
    mkdirSync(share, { recursive: true });
    chmodSync(share, 0o555);

    const result = install('1.0.0');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('permissions');
  });

  it('warns when ~/.local/bin is not on PATH, and stays quiet when it is', () => {
    makeRelease('1.0.0');
    const bin = join(home, '.local', 'bin');

    const without = install('1.0.0');
    expect(without.status).toBe(0);
    expect(without.stderr).toContain('is not on your PATH');

    const withBin = install('1.0.0', { PATH: `${bin}:${process.env.PATH ?? ''}` });
    expect(withBin.status).toBe(0);
    expect(withBin.stderr).not.toContain('is not on your PATH');
  });
});
