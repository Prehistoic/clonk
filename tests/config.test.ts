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
      write({ schemaVersion: 1, preset: 'default', scm: 'github', stack: 'python', profile });
      expect(await loadProjectConfig(dir)).toEqual({
        status: 'ok',
        config: { schemaVersion: 1, preset: 'default', scm: 'github', stack: 'python' },
      });
    },
  );

  it('loads a config without a profile and writes none', async () => {
    const config = {
      schemaVersion: 1 as const,
      preset: 'custom' as const,
      scm: 'none' as const,
      stack: null,
    };
    await saveProjectConfig(dir, config);
    expect(await loadProjectConfig(dir)).toEqual({ status: 'ok', config });
    expect(readFileSync(join(dir, '.clonk', 'config.json'), 'utf8')).not.toContain('profile');
  });
});
