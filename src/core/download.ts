import { createHash } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultExec, type Download, type Exec } from './toolchain.js';

export interface DownloadDeps {
  fetch?: typeof fetch;
  exec?: Exec;
  /** Where the binary is put; `~/.local/bin` by default. */
  binDir?: string;
  arch?: string;
}

export type DownloadResult = { ok: true; path: string } | { ok: false; detail: string };

/** The directory downloaded tools are installed into. */
export function defaultBinDir(): string {
  return join(homedir(), '.local', 'bin');
}

/**
 * Downloads the pinned release archive for this CPU, checks its SHA-256 before anything is
 * unpacked, extracts the one binary and installs it. Never throws: a problem is returned.
 */
export async function installDownload(
  download: Download,
  deps: DownloadDeps = {},
): Promise<DownloadResult> {
  const { fetch: doFetch = fetch, exec = defaultExec, arch = process.arch } = deps;
  const binDir = deps.binDir ?? defaultBinDir();
  const asset = download.assets[arch];
  if (asset === undefined) return { ok: false, detail: `no download for the ${arch} architecture` };
  const work = await mkdtemp(join(tmpdir(), 'clonk-download-'));
  try {
    const response = await doFetch(asset.url);
    if (!response.ok)
      return { ok: false, detail: `download failed: HTTP ${String(response.status)}` };
    const archive = Buffer.from(await response.arrayBuffer());
    const actual = createHash('sha256').update(archive).digest('hex');
    if (actual !== asset.sha256) {
      return { ok: false, detail: 'checksum mismatch: the download was discarded' };
    }
    const file = join(work, 'archive.tar.gz');
    await writeFile(file, archive);
    const unpacked = await exec(['tar', '-xzf', file, '-C', work, download.binary], work);
    if (unpacked.code !== 0) return { ok: false, detail: 'could not unpack the archive' };
    await mkdir(binDir, { recursive: true });
    const target = join(binDir, download.binary);
    await copyFile(join(work, download.binary), target);
    await chmod(target, 0o755);
    return { ok: true, path: target };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
