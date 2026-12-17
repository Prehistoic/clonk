import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';

const ID = 'ci/github-branch-policy';
let catalog: Catalog;
let dir: string;
let script: string;

beforeAll(async () => {
  catalog = await loadCatalog();
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-policy-'));
  const file = catalog.get(ID)?.files.find((f) => f.path.endsWith('check-branch-policy.sh'));
  if (file === undefined) throw new Error('script missing');
  script = join(dir, 'check.sh');
  writeFileSync(script, file.content);
  chmodSync(script, 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function check(base: string, head: string, files: Record<string, string> = {}) {
  const work = mkdtempSync(join(dir, 'work-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(work, name), text);
  const result = spawnSync('bash', [script, base, head], { cwd: work, encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

describe('ci/github-branch-policy', () => {
  it('is a custom-only, executable-script component with a valid workflow', () => {
    const component = catalog.get(ID);
    expect(component?.presets).toEqual(['custom']);
    const script = component?.files.find((f) => f.path.endsWith('check-branch-policy.sh'));
    expect(script?.executable).toBe(true);
    const workflow = component?.files.find((f) => f.path.endsWith('branch-policy.yml'));
    const parsed = parse(workflow?.content ?? '') as {
      on: { pull_request: { branches: string[] } };
    };
    expect(parsed.on.pull_request.branches).toEqual(['main']);
    expect(workflow?.content).toContain('.github/scripts/check-branch-policy.sh');
  });

  it('ignores pull requests that do not target main', () => {
    expect(check('release/1.0.0', 'feature/x').code).toBe(0);
  });

  it.each(['feature/x', 'release/next', 'hotfix/1.0.0'])('rejects %s into main', (head) => {
    const result = check('main', head);
    expect(result.code).toBe(1);
    expect(result.out).toContain('must come from release/<version>');
  });

  it('accepts a release branch when no manifest or changelog exists', () => {
    expect(check('main', 'release/1.2.3').code).toBe(0);
    expect(check('main', 'release/2.0.0-rc.1').code).toBe(0);
  });

  it('checks package.json and CHANGELOG.md when they exist', () => {
    const files = { 'package.json': '{"version":"1.2.3"}', 'CHANGELOG.md': '## [1.2.3] - today\n' };
    expect(check('main', 'release/1.2.3', files).code).toBe(0);
    expect(check('main', 'release/1.2.4', files).out).toContain('package.json says 1.2.3');
    expect(check('main', 'release/1.2.3', { 'CHANGELOG.md': '## [1.2.2]\n' }).out).toContain(
      "no '## [1.2.3]' section",
    );
  });
});
