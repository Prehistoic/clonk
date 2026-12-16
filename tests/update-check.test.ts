import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CACHE_TTL_MS,
  FAILURE_TTL_MS,
  checkForUpdate,
  fetchLatestVersion,
  formatNotice,
} from '../src/core/update-check.js';

let dir: string;
let cacheFile: string;
const NOW = 1_800_000_000_000;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-update-'));
  cacheFile = join(dir, 'cache', 'update-check.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function release(tag: string): typeof fetch {
  return vi.fn(async () => Response.json({ tag_name: tag })) as unknown as typeof fetch;
}

function check(fetchFn: typeof fetch, overrides: Record<string, unknown> = {}) {
  return checkForUpdate({
    currentVersion: '1.0.0',
    env: { XDG_CONFIG_HOME: join(dir, 'config') },
    stdoutIsTTY: true,
    now: () => NOW,
    fetchFn,
    cacheFile,
    ...overrides,
  });
}

function writeCache(value: unknown): void {
  mkdirSync(join(dir, 'cache'), { recursive: true });
  writeFileSync(cacheFile, typeof value === 'string' ? value : JSON.stringify(value));
}

describe('checkForUpdate', () => {
  it('reports a newer release', async () => {
    expect(await check(release('v1.1.0'))).toEqual({ current: '1.0.0', latest: '1.1.0' });
  });

  it('is silent when current or ahead of the latest release', async () => {
    expect(await check(release('v1.0.0'))).toBeNull();
    expect(await check(release('v0.9.0'))).toBeNull();
  });

  it('does not make a second request within 24 hours', async () => {
    const fetchFn = release('v1.1.0');
    await check(fetchFn);
    const second = await check(fetchFn, { now: () => NOW + CACHE_TTL_MS - 1 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ current: '1.0.0', latest: '1.1.0' });
  });

  it('asks again once the cache has expired', async () => {
    const fetchFn = release('v1.1.0');
    await check(fetchFn);
    await check(fetchFn, { now: () => NOW + CACHE_TTL_MS });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('treats a corrupt cache file as a miss', async () => {
    writeCache('{not json');
    const fetchFn = release('v1.1.0');
    expect(await check(fetchFn)).not.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(readFileSync(cacheFile, 'utf8'))).toMatchObject({ latest: '1.1.0' });
  });

  it('treats a cache with the wrong shape as a miss', async () => {
    writeCache({ checkedAt: 'yesterday', latest: 42 });
    const fetchFn = release('v1.1.0');
    await check(fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('treats a timestamp in the future as expired', async () => {
    writeCache({ checkedAt: NOW + 3_600_000, latest: '9.9.9' });
    const fetchFn = release('v1.1.0');
    expect(await check(fetchFn)).toEqual({ current: '1.0.0', latest: '1.1.0' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('stays silent when offline, and does not retry for an hour', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await check(fetchFn)).toBeNull();
    expect(await check(fetchFn, { now: () => NOW + FAILURE_TTL_MS - 1 })).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await check(fetchFn, { now: () => NOW + FAILURE_TTL_MS })).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('stays silent on HTTP errors and unexpected payloads', async () => {
    const limited = vi.fn(async () => new Response('rate limited', { status: 403 }));
    expect(await check(limited as unknown as typeof fetch)).toBeNull();
    expect(await check(release('latest'), { cacheFile: join(dir, 'other.json') })).toBeNull();
    const noTag = vi.fn(async () => Response.json({ name: 'x' }));
    expect(
      await check(noTag as unknown as typeof fetch, { cacheFile: join(dir, 'o2.json') }),
    ).toBeNull();
  });

  it('passes a timeout signal to the request', async () => {
    const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return Response.json({ tag_name: 'v1.1.0' });
    });
    await check(fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('survives two concurrent runs at cache expiry and leaves a valid cache', async () => {
    const fetchFn = release('v1.1.0');
    const [a, b] = await Promise.all([check(fetchFn), check(fetchFn)]);
    expect(a).toEqual(b);
    expect(JSON.parse(readFileSync(cacheFile, 'utf8'))).toMatchObject({ latest: '1.1.0' });
    expect(readdirSync(join(dir, 'cache'))).toEqual(['update-check.json']); // no temp files left
  });

  it('still works when the cache cannot be written', async () => {
    writeFileSync(join(dir, 'cache'), 'a file where the directory should be');
    expect(await check(release('v1.1.0'))).toEqual({ current: '1.0.0', latest: '1.1.0' });
  });
});

describe('opt-outs', () => {
  const never = () => vi.fn() as unknown as typeof fetch;

  it('does nothing when stdout is not a terminal', async () => {
    const fetchFn = never();
    expect(await check(fetchFn, { stdoutIsTTY: false })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('does nothing in CI', async () => {
    const fetchFn = never();
    expect(await check(fetchFn, { env: { CI: 'true' } })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('does nothing with CLONK_NO_UPDATE_CHECK set', async () => {
    const fetchFn = never();
    expect(await check(fetchFn, { env: { CLONK_NO_UPDATE_CHECK: '1' } })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('does nothing when the user config sets updateCheck to false', async () => {
    mkdirSync(join(dir, 'config', 'clonk'), { recursive: true });
    writeFileSync(join(dir, 'config', 'clonk', 'config.json'), '{"updateCheck": false}');
    const fetchFn = never();
    expect(await check(fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('ignores a malformed user config and still checks', async () => {
    mkdirSync(join(dir, 'config', 'clonk'), { recursive: true });
    writeFileSync(join(dir, 'config', 'clonk', 'config.json'), 'oops');
    expect(await check(release('v1.1.0'))).not.toBeNull();
  });
});

describe('fetchLatestVersion', () => {
  it('requests the latest-release endpoint of the repository', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ tag_name: 'v2.0.0' }));
    expect(await fetchLatestVersion(fetchFn)).toBe('2.0.0');
    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.github.com/repos/Prehistoic/clonk/releases/latest',
    );
  });
});

describe('formatNotice', () => {
  it('names both versions, the update command and the changelog', () => {
    const text = formatNotice({ current: '1.0.0', latest: '1.1.0' });
    expect(text).toContain('1.1.0');
    expect(text).toContain('you have 1.0.0');
    expect(text).toContain('clonk update');
    expect(text).toContain('https://github.com/Prehistoic/clonk/releases/tag/v1.1.0');
  });
});
