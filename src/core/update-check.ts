import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { REPO } from './constants.js';
import { cacheDir, type Env } from './paths.js';
import { isNewer, isValidVersion } from './semver.js';
import { readUserConfig } from './user-config.js';

/** A successful lookup is trusted for a day; a failed one (offline) is retried after an hour. */
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const FAILURE_TTL_MS = 60 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 2000;

export interface UpdateInfo {
  current: string;
  latest: string;
}

export interface CheckOptions {
  currentVersion: string;
  env?: Env;
  stdoutIsTTY: boolean;
  now?: () => number;
  fetchFn?: typeof fetch;
  cacheFile?: string;
  timeoutMs?: number;
}

interface CacheEntry {
  checkedAt: number;
  /** null records a failed lookup so offline users are not re-tried on every command. */
  latest: string | null;
}

/**
 * Asks GitHub for the latest published release. Returns null on any failure (offline, timeout,
 * rate limit, unexpected payload): an update notice is a courtesy and must never break a command.
 * Draft releases are never returned by this endpoint.
 */
export async function fetchLatestVersion(
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  repo: string = REPO,
): Promise<string | null> {
  try {
    const response = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'clonk' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null || !('tag_name' in body)) return null;
    const tag = (body as { tag_name: unknown }).tag_name;
    if (typeof tag !== 'string') return null;
    const version = tag.replace(/^v/, '');
    return isValidVersion(version) ? version : null;
  } catch {
    return null;
  }
}

/** Returns the cached entry if it is still fresh. Corrupt files and future timestamps count as misses. */
async function readFreshCache(file: string, now: number): Promise<CacheEntry | null> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { checkedAt, latest } = parsed as Record<string, unknown>;
  if (typeof checkedAt !== 'number' || !Number.isFinite(checkedAt)) return null;
  if (latest !== null && (typeof latest !== 'string' || !isValidVersion(latest))) return null;
  if (checkedAt > now) return null; // clock skew: a timestamp from the future is not trustworthy
  const ttl = latest === null ? FAILURE_TTL_MS : CACHE_TTL_MS;
  if (now - checkedAt >= ttl) return null;
  return { checkedAt, latest };
}

/**
 * Writes the cache through a temp file and a rename, so a concurrent reader never sees half a file.
 * A failure to write (read-only home, full disk) only costs an extra request next time.
 */
async function writeCache(file: string, entry: CacheEntry): Promise<void> {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(tmp, JSON.stringify(entry));
    await rename(tmp, file);
  } catch {
    await rm(tmp, { force: true }).catch(() => undefined);
  }
}

/**
 * Decides whether to look for an update at all. No check in CI, when stdout is not a terminal
 * (the notice would pollute piped output), or when the user opted out.
 */
async function isEnabled(env: Env, stdoutIsTTY: boolean): Promise<boolean> {
  if (!stdoutIsTTY) return false;
  if (env['CI'] !== undefined && env['CI'] !== '') return false;
  if (env['CLONK_NO_UPDATE_CHECK'] !== undefined && env['CLONK_NO_UPDATE_CHECK'] !== '') {
    return false;
  }
  return (await readUserConfig(env)).updateCheck;
}

/** Returns update info when a newer release exists, otherwise null. Never rejects. */
export async function checkForUpdate(options: CheckOptions): Promise<UpdateInfo | null> {
  const env = options.env ?? process.env;
  if (!(await isEnabled(env, options.stdoutIsTTY))) return null;

  const now = (options.now ?? Date.now)();
  const file = options.cacheFile ?? join(cacheDir(env), 'update-check.json');

  let latest: string | null;
  const cached = await readFreshCache(file, now);
  if (cached !== null) {
    latest = cached.latest;
  } else {
    latest = await fetchLatestVersion(options.fetchFn, options.timeoutMs);
    await writeCache(file, { checkedAt: now, latest });
  }

  if (latest === null || !isNewer(latest, options.currentVersion)) return null;
  return { current: options.currentVersion, latest };
}

export function formatNotice(info: UpdateInfo, repo: string = REPO): string {
  return (
    `\nclonk ${info.latest} is available (you have ${info.current}). Run \`clonk update\` to upgrade.\n` +
    `Changelog: https://github.com/${repo}/releases/tag/v${info.latest}\n`
  );
}
