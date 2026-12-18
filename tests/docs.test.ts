import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInfo } from '../src/commands/info.js';
import { loadCatalog } from '../src/core/catalog.js';
import { createFormatter } from '../src/ui/format.js';
import {
  generateDocs,
  renderCatalogListing,
  renderComponentMarkdown,
  renderComponentText,
  renderIndexMarkdown,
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
    expect(text).toContain('What it does');
    expect(text).toContain('Presets');
    expect(text).toContain('[ok] minimal');
    expect(text).toContain('.claude/commands/review.md (created)');
  });

  it('builds an index with a table of contents, marks and notes', async () => {
    const catalog = await loadCatalog();
    const index = renderIndexMarkdown(catalog);
    expect(index).toContain('## Contents');
    expect(index).toContain('- [Slash commands](#slash-commands)');
    expect(index).toContain('| Component | Summary | minimal | default | custom | Notes |');
    expect(index).toContain('| [command/review](command/review.md) |');
    const row = (id: string) => index.split('\n').find((l) => l.startsWith(`| [${id}]`)) ?? '';
    expect(row('command/review')).toMatch(/\| ✓ \| ✓ \| ✓ \|/);
    expect(row('rule/security')).toMatch(/\| – \| ✓ \| ✓ \|/);
    expect(row('rule/gitflow')).toContain('git flow: feature to release to main');
    expect(row('rule/basic-gitflow')).toContain('git flow: feature to main');
    const needing = catalog.components.find((c) => c.requiredCommands.length > 0);
    if (needing === undefined) throw new Error('no component declares requiredCommands');
    expect(row(needing.id)).toContain(`needs \`${needing.requiredCommands[0]}\``);
    for (const c of catalog.components) expect(index).toContain(`](${c.id}.md)`);
  });

  it('links each component page back to the catalog', async () => {
    const component = (await loadCatalog()).get('rule/gitflow');
    if (component === undefined) throw new Error('rule/gitflow is missing from the catalog');
    const markdown = renderComponentMarkdown(component);
    expect(markdown).toContain('(../README.md)');
    expect(markdown).toContain('## Git flow');
  });

  it('is deterministic', async () => {
    const catalog = await loadCatalog();
    expect([...generateDocs(catalog)]).toEqual([...generateDocs(catalog)]);
    expect(renderCatalogListing(catalog)).toBe(renderCatalogListing(catalog));
  });
});

// eslint-disable-next-line no-control-regex
const ANSI_CODES = /\u001b\[[0-9;]*m/g;

describe('terminal rendering', () => {
  // eslint-disable-next-line no-control-regex
  const ansi = /\u001b\[/;
  const colored = createFormatter({ color: true, width: 60, unicode: true });

  it('is plain by default and contains every id and summary', async () => {
    const catalog = await loadCatalog();
    const listing = renderCatalogListing(catalog);
    expect(listing).not.toMatch(ansi);
    for (const c of catalog.components) {
      expect(listing).toContain(c.id);
      expect(listing.replace(/\s+/g, ' ')).toContain(c.summary);
      const text = renderComponentText(c);
      expect(text).not.toMatch(ansi);
      expect(text).toContain(c.id);
      expect(text.replace(/\s+/g, ' ')).toContain(c.summary);
    }
  });

  it('wraps to the formatter width', async () => {
    const catalog = await loadCatalog();
    const narrow = createFormatter({ color: false, width: 60, unicode: false });
    for (const line of renderCatalogListing(catalog, narrow).split('\n')) {
      expect(line.length).toBeLessThanOrEqual(60);
    }
  });

  it('colours output with a colour formatter and keeps every id', async () => {
    const catalog = await loadCatalog();
    const listing = renderCatalogListing(catalog, colored);
    expect(listing).toMatch(ansi);
    const bare = listing.replace(ANSI_CODES, '');
    for (const c of catalog.components) expect(bare).toContain(c.id);
    const component = catalog.find('command/review');
    if (component === undefined) throw new Error('command/review missing');
    const text = renderComponentText(component, colored);
    expect(text).toMatch(ansi);
    expect(text).toContain('✓');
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
    expect(out.join('\n').replace(ANSI_CODES, '')).toContain('command/review');
    expect(out.join('\n')).toContain('rule/conventional-commits');
  });

  it('shows one component by full id or bare name', async () => {
    for (const query of ['command/review', 'review']) {
      const { out, io } = capture();
      expect(await runInfo(query, { io })).toBe(0);
      expect(out.join('\n').replace(ANSI_CODES, '')).toContain('When to use');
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
    const text = out.join('\n').replace(ANSI_CODES, '');
    expect(text).toContain('Presets');
    expect(text).not.toMatch(
      /\[ok\] (minimal|default|custom|full)|✓ (minimal|default|custom|full)/,
    );
  });
});
