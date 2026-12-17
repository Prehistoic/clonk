import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInfo } from '../src/commands/info.js';
import { loadCatalog } from '../src/core/catalog.js';
import {
  generateDocs,
  renderCatalogListing,
  renderComponentMarkdown,
  renderComponentText,
} from '../src/core/docs.js';

const docsRoot = resolve(import.meta.dirname, '..', 'docs', 'components');

describe('committed docs', () => {
  it('match the templates (run `npm run docs` if this fails)', async () => {
    const generated = generateDocs(await loadCatalog());
    for (const [path, content] of generated) {
      expect(readFileSync(join(docsRoot, path), 'utf8'), path).toBe(content);
    }
  });
});

describe('rendering', () => {
  it('documents every section for a component', async () => {
    const component = (await loadCatalog()).get('command/review');
    if (component === undefined) throw new Error('command/review is missing from the catalog');
    const markdown = renderComponentMarkdown(component);
    for (const heading of [
      '# command/review',
      '## What it does',
      '## When to use it',
      '## Trade-offs',
      '## Requires',
      '## Included in presets',
      '## What it changes in your project',
    ]) {
      expect(markdown).toContain(heading);
    }
    expect(markdown).toContain('.claude/commands/review.md (created)');
    const text = renderComponentText(component);
    expect(text).toContain('WHAT IT DOES');
    expect(text).toContain('INCLUDED IN PRESETS: minimal, default, custom');
  });

  it('is deterministic', async () => {
    const catalog = await loadCatalog();
    expect([...generateDocs(catalog)]).toEqual([...generateDocs(catalog)]);
    expect(renderCatalogListing(catalog)).toBe(renderCatalogListing(catalog));
  });
});

describe('runInfo', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-info-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function capture() {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) } };
  }

  it('lists every component with no argument', async () => {
    const { out, io } = capture();
    expect(await runInfo(undefined, { io })).toBe(0);
    expect(out.join('\n')).toContain('command/review');
    expect(out.join('\n')).toContain('rule/conventional-commits');
  });

  it('shows one component by full id or bare name', async () => {
    for (const query of ['command/review', 'review']) {
      const { out, io } = capture();
      expect(await runInfo(query, { io })).toBe(0);
      expect(out.join('\n')).toContain('WHEN TO USE IT');
    }
  });

  it('suggests close matches and exits non-zero for an unknown component', async () => {
    const { err, io } = capture();
    expect(await runInfo('revie', { io })).toBe(1);
    expect(err.join('\n')).toMatch(/Did you mean: .*command\/review/);
  });

  it('points to the listing when nothing is close', async () => {
    const { err, io } = capture();
    expect(await runInfo('zzz', { io })).toBe(1);
    expect(err.join('\n')).toContain('Run `clonk info` to list every component.');
  });

  it('works against a custom catalog directory', async () => {
    const base = join(dir, 'components', 'command', 'only');
    mkdirSync(join(base, 'files', '.claude', 'commands'), { recursive: true });
    writeFileSync(
      join(base, 'component.yaml'),
      'summary: S\ndescription: D\nwhenToUse: W\ntradeoffs: T\n',
    );
    writeFileSync(
      join(base, 'files', '.claude', 'commands', 'only.md'),
      '---\ndescription: x\n---\nBody\n',
    );
    const catalog = await loadCatalog(dir);
    const { out, io } = capture();
    expect(await runInfo('only', { catalog, io })).toBe(0);
    expect(out.join('\n')).toContain('INCLUDED IN PRESETS: none (opt-in only)');
  });
});
