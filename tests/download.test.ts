import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installDownload } from '../src/core/download.js';
import { loadToolchain } from '../src/core/toolchain.js';

let dir: string;
let archive: Buffer;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-dl-'));
  const src = join(dir, 'src');
  spawnSync('mkdir', [src]);
  writeFileSync(join(src, 'faketool'), '#!/bin/sh\necho 1.0.0\n');
  const tgz = join(dir, 'faketool.tar.gz');
  spawnSync('tar', ['-czf', tgz, '-C', src, 'faketool']);
  archive = readFileSync(tgz);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');
const serve =
  (body: Buffer, status = 200): typeof fetch =>
  () =>
    Promise.resolve(new Response(new Uint8Array(body), { status }));
const download = (hash: string) => ({
  binary: 'faketool',
  assets: { x64: { url: 'https://example.test/faketool.tar.gz', sha256: hash } },
});

describe('installDownload', () => {
  it('verifies the checksum, unpacks and installs an executable binary', async () => {
    const binDir = join(dir, 'bin');
    const result = await installDownload(download(sha(archive)), {
      fetch: serve(archive),
      binDir,
      arch: 'x64',
    });
    expect(result).toEqual({ ok: true, path: join(binDir, 'faketool') });
    expect(statSync(join(binDir, 'faketool')).mode & 0o111).not.toBe(0);
    expect(readFileSync(join(binDir, 'faketool'), 'utf8')).toContain('1.0.0');
  });

  it('discards a download whose checksum does not match', async () => {
    const binDir = join(dir, 'bin');
    const result = await installDownload(download('0'.repeat(64)), {
      fetch: serve(archive),
      binDir,
      arch: 'x64',
    });
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain('checksum mismatch');
    expect(existsSync(join(binDir, 'faketool'))).toBe(false);
  });

  it('reports an HTTP error, an unsupported architecture and a network failure', async () => {
    const base = { binDir: join(dir, 'bin'), arch: 'x64' };
    expect(
      await installDownload(download(sha(archive)), { ...base, fetch: serve(archive, 404) }),
    ).toEqual({ ok: false, detail: 'download failed: HTTP 404' });
    expect(
      await installDownload(download(sha(archive)), {
        ...base,
        fetch: serve(archive),
        arch: 'mips',
      }),
    ).toMatchObject({ ok: false });
    const broken: typeof fetch = () => Promise.reject(new Error('offline'));
    expect(await installDownload(download(sha(archive)), { ...base, fetch: broken })).toEqual({
      ok: false,
      detail: 'offline',
    });
  });
});

describe('betterleaks in the common toolchain', () => {
  it('is pinned to a checksum for each supported architecture', async () => {
    const tool = (await loadToolchain('go')).tools.find((t) => t.id === 'betterleaks');
    const download = tool?.installers['default']?.download;
    expect(download?.binary).toBe('betterleaks');
    for (const arch of ['x64', 'arm64']) {
      const asset = download?.assets[arch];
      expect(asset?.url).toMatch(
        /^https:\/\/github\.com\/betterleaks\/betterleaks\/releases\/download\/v/,
      );
      expect(asset?.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
