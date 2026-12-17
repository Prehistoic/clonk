import { PRESETS, KINDS, type Catalog, type Component, type Kind } from './catalog.js';

const KIND_TITLES: Record<Kind, string> = {
  core: 'Core setup',
  agent: 'Agents',
  command: 'Slash commands',
  skill: 'Skills',
  hook: 'Hooks',
  stack: 'Language toolchains',
  rule: 'Rules',
  mcp: 'MCP servers',
  ci: 'CI workflows',
  'repo-file': 'Repository files',
  'scm-file': 'Collaboration files',
  user: 'User-level setup (~/.claude)',
};

function bullets(items: readonly string[], empty: string): string {
  return items.length === 0 ? empty : items.map((item) => `- \`${item}\``).join('\n');
}

function describeChanges(component: Component): string[] {
  const created = new Set(component.files.map((f) => f.path));
  return component.touches.map((path) => {
    if (created.has(path)) return `${path} (created)`;
    if (path === 'CLAUDE.md' || path === '.gitignore') {
      return `${path} (a clonk-managed section is added or updated; the rest is untouched)`;
    }
    return `${path} (merged: existing entries are kept)`;
  });
}

/** Full documentation page for one component, as Markdown. Deterministic, so it can be diffed. */
export function renderComponentMarkdown(component: Component): string {
  const presets = PRESETS.map(
    (preset) => `- ${preset}: ${component.presets.includes(preset) ? 'included' : 'not included'}`,
  );
  const changes = describeChanges(component).map((c) => `- ${c}`);
  return [
    `# ${component.id}`,
    '',
    `> ${component.summary}`,
    '',
    '## What it does',
    '',
    component.description,
    '',
    '## When to use it',
    '',
    component.whenToUse,
    '',
    '## Trade-offs',
    '',
    component.tradeoffs,
    '',
    '## Requires',
    '',
    bullets(component.requires, 'Nothing beyond Claude Code itself.'),
    '',
    '## Included in presets',
    '',
    ...presets,
    '',
    '## What it changes in your project',
    '',
    ...changes,
    '',
  ].join('\n');
}

/** The index page listing every component by kind. */
export function renderIndexMarkdown(catalog: Catalog): string {
  const lines = [
    '# Component catalog',
    '',
    'Everything clonk can install, with what it does and what it costs. Run `clonk info <component>`',
    'for the same information in your terminal.',
    '',
    'This directory is generated from the templates. Do not edit it by hand: run `npm run docs`.',
    '',
  ];
  for (const kind of KINDS) {
    const components = catalog.byKind(kind);
    if (components.length === 0) continue;
    lines.push(
      `## ${KIND_TITLES[kind]}`,
      '',
      '| Component | Summary | minimal | default | custom |',
      '|---|---|---|---|---|',
    );
    for (const c of components) {
      const marks = PRESETS.map((p) => (c.presets.includes(p) ? 'yes' : '-'));
      lines.push(`| [${c.id}](${c.id}.md) | ${c.summary} | ${marks.join(' | ')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Every generated documentation file, keyed by path relative to `docs/components/`. */
export function generateDocs(catalog: Catalog): Map<string, string> {
  const files = new Map<string, string>();
  files.set('README.md', renderIndexMarkdown(catalog));
  for (const component of catalog.components) {
    files.set(`${component.id}.md`, renderComponentMarkdown(component));
  }
  return files;
}

/** Plain-text rendering for the terminal (`clonk info <component>`). */
export function renderComponentText(component: Component): string {
  const indent = (text: string) =>
    text
      .split('\n')
      .map((line) => (line === '' ? '' : `  ${line}`))
      .join('\n');
  const presets =
    component.presets.length === 0 ? 'none (opt-in only)' : component.presets.join(', ');
  return [
    `${component.id}`,
    component.summary,
    '',
    'WHAT IT DOES',
    indent(component.description),
    '',
    'WHEN TO USE IT',
    indent(component.whenToUse),
    '',
    'TRADE-OFFS',
    indent(component.tradeoffs),
    '',
    'REQUIRES',
    component.requires.length === 0
      ? '  Nothing beyond Claude Code itself.'
      : component.requires.map((r) => `  - ${r}`).join('\n'),
    '',
    `INCLUDED IN PRESETS: ${presets}`,
    '',
    'WHAT IT CHANGES IN YOUR PROJECT',
    describeChanges(component)
      .map((c) => `  - ${c}`)
      .join('\n'),
    '',
  ].join('\n');
}

/** One line per component, grouped by kind, for `clonk info` with no argument. */
export function renderCatalogListing(catalog: Catalog): string {
  const lines: string[] = [];
  for (const kind of KINDS) {
    const components = catalog.byKind(kind);
    if (components.length === 0) continue;
    lines.push(KIND_TITLES[kind].toUpperCase());
    for (const c of components) lines.push(`  ${c.id.padEnd(32)} ${c.summary}`);
    lines.push('');
  }
  lines.push('Run `clonk info <component>` for details.');
  return lines.join('\n');
}
