import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadProjectConfig, saveProjectConfig } from '../src/core/config.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-config-'));
  mkdirSync(join(dir, '.clonk'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (value: unknown) =>
  writeFileSync(join(dir, '.clonk', 'config.json'), JSON.stringify(value));

describe('project config', () => {
  it.each(['strict', 'minimal', 'nonsense', 42])(
    'ignores a legacy profile field (%s)',
    async (profile) => {
      write({
        schemaVersion: 1,
        preset: 'default',
        scm: 'github',
        stack: 'python',
        gitFlow: 'main',
        profile,
      });
      expect(await loadProjectConfig(dir)).toEqual({
        status: 'ok',
        config: {
          schemaVersion: 1,
          preset: 'default',
          scm: 'github',
          stack: 'python',
          gitFlow: 'main',
        },
      });
    },
  );

  it('loads a config without a profile and writes none', async () => {
    const config = {
      schemaVersion: 1 as const,
      preset: 'custom' as const,
      scm: 'none' as const,
      stack: null,
      gitFlow: 'main' as const,
    };
    await saveProjectConfig(dir, config);
    expect(await loadProjectConfig(dir)).toEqual({ status: 'ok', config });
    expect(readFileSync(join(dir, '.clonk', 'config.json'), 'utf8')).not.toContain('profile');
  });

  it.each(['uv', 'pip', 'poetry'])('round trips the %s package manager', async (packageManager) => {
    const config = {
      schemaVersion: 1 as const,
      preset: 'default' as const,
      scm: 'github' as const,
      stack: 'python',
      gitFlow: 'main' as const,
      packageManager,
    };
    await saveProjectConfig(dir, config);
    expect(await loadProjectConfig(dir)).toEqual({ status: 'ok', config });
  });

  it.each(['npm', 7, null])('rejects the package manager %s', async (packageManager) => {
    write({
      schemaVersion: 1,
      preset: 'default',
      scm: 'github',
      stack: 'python',
      gitFlow: 'main',
      packageManager,
    });
    expect(await loadProjectConfig(dir)).toEqual({
      status: 'corrupt',
      reason: 'invalid packageManager',
    });
  });

  it.each(['main', 'release'] as const)('round trips the %s git flow', async (gitFlow) => {
    const config = {
      schemaVersion: 1 as const,
      preset: 'default' as const,
      scm: 'github' as const,
      stack: null,
      gitFlow,
    };
    await saveProjectConfig(dir, config);
    expect(await loadProjectConfig(dir)).toEqual({ status: 'ok', config });
  });

  it.each([undefined, 'trunk', 3, null])('treats git flow %s as corrupt', async (gitFlow) => {
    write({ schemaVersion: 1, preset: 'default', scm: 'github', stack: null, gitFlow });
    expect(await loadProjectConfig(dir)).toEqual({ status: 'corrupt', reason: 'invalid gitFlow' });
  });
});
