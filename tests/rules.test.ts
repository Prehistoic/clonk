import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';

const body = async (id: string) => {
  const component = (await loadCatalog()).get(id);
  if (component === undefined) throw new Error(`${id} is missing from the catalog`);
  return component;
};

describe('always-loaded rules', () => {
  it.each([
    ['rule/security', '.claude/rules/security.md'],
    ['rule/testing', '.claude/rules/testing.md'],
  ])('%s is in the default and custom presets and has no paths frontmatter', async (id, path) => {
    const component = await body(id);
    expect(component.presets).toEqual(expect.arrayContaining(['default', 'custom']));
    const file = component.files.find((f) => f.path === path);
    expect(file, path).toBeDefined();
    expect(file?.content).not.toMatch(/^---/);
  });

  it('repo-hygiene points at the new rules without repeating them', async () => {
    const text = (await body('rule/repo-hygiene')).files[0]?.content ?? '';
    expect(text).toContain('security.md');
    expect(text).toContain('testing.md');
    expect(text).not.toMatch(/secret|token/i);
    expect(text).not.toMatch(/add or update tests/i);
    expect(text).toContain('CHANGELOG.md');
  });
});
