import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, type Catalog } from '../src/core/catalog.js';
import { planInstall } from '../src/core/install.js';

const SKILLS: Record<string, string> = {
  tdd: 'Implement behaviour test-first: failing test, minimal change, refactor. Use for new features and bug fixes.',
  debug:
    'Find a root cause before fixing: reproduce, isolate, hypothesise, verify. Use for failing tests or unexpected behaviour.',
  refactor:
    'Restructure code in small, behaviour-preserving steps with tests green. Use for cleanup and restructuring, not for new behaviour.',
};

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalog();
});

describe.each(Object.entries(SKILLS))('skill/%s', (name, description) => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-skill-'));
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('is in the default and custom presets but not minimal', () => {
    const presets = catalog.get(`skill/${name}`)?.presets;
    expect(presets).toEqual(['default', 'custom']);
  });

  it('has the expected frontmatter', () => {
    const file = catalog.get(`skill/${name}`)?.files[0];
    expect(file?.path).toBe(`.claude/skills/${name}/SKILL.md`);
    const text = file?.content ?? '';
    expect(text).toMatch(new RegExp(`^---\\nname: ${name}\\n`));
    expect(text).toContain(`description: '${description}'`);
    expect(text).toMatch(/^1\. /m);
  });

  it('installs to .claude/skills/<name>/SKILL.md', async () => {
    const component = catalog.get(`skill/${name}`);
    expect(component).toBeDefined();
    if (!component) return;
    const plan = await planInstall(dir, [component]);
    const change = plan.changes.find((c) => c.path === `.claude/skills/${name}/SKILL.md`);
    expect(change?.action).toBe('create');
    expect(change?.newContent).toContain(`name: ${name}`);
  });
});

describe('skill/debug', () => {
  it('forbids fixing before a reproduction and ends with a regression test', () => {
    const text = catalog.get('skill/debug')?.files[0]?.content ?? '';
    expect(text).toMatch(/until step 1 succeeds/);
    expect(text).toMatch(/regression test/);
    expect(text).toContain('test-runner');
  });
});

describe('skill/refactor', () => {
  it('requires characterization tests and one step per commit', () => {
    const text = catalog.get('skill/refactor')?.files[0]?.content ?? '';
    expect(text).toMatch(/characterization tests/);
    expect(text).toMatch(/one small step/i);
    expect(text).toMatch(/Change no behaviour/);
  });
});

describe('refactor and code-simplifier', () => {
  it('reference each other', () => {
    const skill = catalog.get('skill/refactor')?.files[0]?.content ?? '';
    const agent = catalog.get('agent/code-simplifier')?.files[0]?.content ?? '';
    expect(skill).toContain('code-simplifier');
    expect(agent).toContain('refactor skill');
  });
});
