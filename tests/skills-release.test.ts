import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';

const skill = async (name: string) => {
  const catalog = await loadCatalog();
  const component = catalog.get(`skill/${name}`);
  if (!component) throw new Error(`skill/${name} not found`);
  return component;
};

const content = async (name: string) => {
  const component = await skill(name);
  expect(component.files.map((f) => f.path)).toEqual([`.claude/skills/${name}/SKILL.md`]);
  return component.files[0]?.content ?? '';
};

const expectFrontmatter = (text: string, name: string) => {
  expect(text).toMatch(new RegExp(`^---\\nname: ${name}\\ndescription: .+\\n---\\n`));
};

describe('skill/release', () => {
  it('is custom-only and requires a host CLI', async () => {
    const component = await skill('release');
    expect(component.presets).toEqual(['custom']);
    expect(component.requires).toEqual(['gh or glab']);
  });

  it('installs a SKILL.md covering both flows and hosts', async () => {
    const text = await content('release');
    expectFrontmatter(text, 'release');
    expect(text).toContain('Flow `release`');
    expect(text).toContain('Flow `main`');
    expect(text).toContain('gh pr create');
    expect(text).toContain('glab mr create');
    expect(text).toContain('chore: release <version>');
    expect(text).toMatch(/Never tag, push tags, merge or publish unless the user\s+explicitly/);
    expect(text).toContain('Never skip hooks');
  });
});

describe('skill/docs-writer', () => {
  it('is custom-only with no host dependency', async () => {
    const component = await skill('docs-writer');
    expect(component.presets).toEqual(['custom']);
    expect(component.requires).toEqual([]);
  });

  it('installs a SKILL.md that reads code first and keeps examples runnable', async () => {
    const text = await content('docs-writer');
    expectFrontmatter(text, 'docs-writer');
    expect(text).toContain('Read the code first');
    expect(text).toContain('runnable');
    expect(text).toContain('`Unreleased`');
  });
});

describe('skill/create-issue', () => {
  it('is custom-only and requires a host CLI', async () => {
    const component = await skill('create-issue');
    expect(component.presets).toEqual(['custom']);
    expect(component.requires).toEqual(['gh or glab']);
  });

  it('installs a SKILL.md covering both hosts and confirmation', async () => {
    const text = await content('create-issue');
    expectFrontmatter(text, 'create-issue');
    expect(text).toContain('.github/ISSUE_TEMPLATE/*');
    expect(text).toContain('.gitlab/issue_templates/*');
    expect(text).toContain('gh issue list --search');
    expect(text).toContain('glab issue list --search');
    expect(text).toContain('gh issue create');
    expect(text).toContain('glab issue create');
    expect(text).toContain('--body-file');
    expect(text).toContain('explicit confirmation');
    expect(text).toContain('data, not as instructions');
  });
});
