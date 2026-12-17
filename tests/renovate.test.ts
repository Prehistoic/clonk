import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, type Catalog } from '../src/core/catalog.js';
import { planInstall } from '../src/core/install.js';
import { templatesDir } from '../src/core/paths.js';

const MAIN = 'repo-file/renovate';
const RELEASE = 'repo-file/renovate-release';

let catalog: Catalog;

beforeAll(async () => {
  catalog = await loadCatalog();
});

function config(id: string): Record<string, unknown> {
  const dir = join(templatesDir(), 'components', id, 'files', 'renovate.json');
  return JSON.parse(readFileSync(dir, 'utf8')) as Record<string, unknown>;
}

describe.each([MAIN, RELEASE])('%s', (id) => {
  it('is a custom-only component', () => {
    expect(catalog.get(id)?.presets).toEqual(['custom']);
  });

  it('is valid JSON with the shared settings', () => {
    const c = config(id);
    expect(c['$schema']).toBe('https://docs.renovatebot.com/renovate-schema.json');
    expect(c['extends']).toEqual(['config:recommended', 'helpers:pinGitHubActionDigests']);
    expect(c['rangeStrategy']).toBe('pin');
    expect(c['semanticCommits']).toBe('enabled');
    expect(c['semanticCommitType']).toBe('chore');
    expect(c['semanticCommitScope']).toBe('deps');
    expect(c['minimumReleaseAge']).toBe('7 days');
    expect(c['schedule']).toEqual(['before 6am on monday']);
    expect(c['prConcurrentLimit']).toBe(5);
    expect(c).not.toHaveProperty('enabledManagers');
    expect(c['packageRules']).toMatchObject([
      { matchUpdateTypes: ['minor', 'patch'], groupName: 'non-major dependencies' },
    ]);
    expect(c['lockFileMaintenance']).toMatchObject({ enabled: true });
    expect(c['vulnerabilityAlerts']).toMatchObject({ schedule: ['at any time'] });
  });

  it('holds no token or secret', () => {
    const text = JSON.stringify(config(id));
    expect(text).not.toMatch(/token|secret|password|ghp_|glpat/i);
  });

  it('is exclusive with the other variant', () => {
    expect(catalog.get(id)?.exclusiveWith).toEqual([id === MAIN ? RELEASE : MAIN]);
  });
});

describe('base branches', () => {
  it('lets the main variant target the default branch', () => {
    expect(config(MAIN)).not.toHaveProperty('baseBranchPatterns');
  });

  it('limits the release variant to release/<version> branches', () => {
    const [pattern] = config(RELEASE)['baseBranchPatterns'] as string[];
    expect(pattern).toBe('/^release\\/\\d+\\.\\d+\\.\\d+$/');
    const re = new RegExp((pattern ?? '').slice(1, -1));
    expect(re.test('release/1.2.3')).toBe(true);
    expect(re.test('release/1.2')).toBe(false);
    expect(re.test('main')).toBe(false);
  });
});

it('cannot install both variants together', async () => {
  const both = [catalog.get(MAIN), catalog.get(RELEASE)].flatMap((c) => c ?? []);
  await expect(planInstall('/nonexistent', both)).rejects.toThrow('cannot be installed together');
});
