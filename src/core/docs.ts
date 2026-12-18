import { createFormatter, type Formatter } from '../ui/format.js';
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
    ...(component.requiredCommands.length === 0
      ? []
      : [
          '## Required commands',
          '',
          'Install these yourself; clonk never installs them. `clonk doctor` checks they are on your PATH.',
          '',
          ...component.requiredCommands.map((c) => `- \`${c}\``),
          '',
        ]),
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

/** Deterministic formatter used when the caller does not supply one: no colour, ASCII marks. */
const plainFormatter = (): Formatter =>
  createFormatter({ color: false, width: 80, unicode: false });

/** Terminal rendering of one component (`clonk info <component>`). */
export function renderComponentText(
  component: Component,
  fmt: Formatter = plainFormatter(),
): string {
  const indent = (text: string) => fmt.wrap(text, undefined, 2);
  const section = (title: string, body: string) => [fmt.label(title), body, ''];
  const created = new Set(component.files.map((f) => f.path));
  const presets = PRESETS.map((preset) =>
    component.presets.includes(preset) ? `${fmt.mark('ok')} ${preset}` : fmt.dim(`  ${preset}`),
  ).join('\n');
  const changes = component.touches.map((path) => {
    const text = describeChanges({ ...component, touches: [path] })[0] ?? path;
    return `${fmt.mark(created.has(path) ? 'ok' : 'info')} ${text}`;
  });
  return [
    fmt.heading(component.id),
    component.summary,
    '',
    ...section('What it does', indent(component.description)),
    ...section('When to use', indent(component.whenToUse)),
    ...section('Trade-offs', indent(component.tradeoffs)),
    ...section(
      'Requires',
      component.requires.length === 0
        ? indent('Nothing beyond Claude Code itself.')
        : indent(component.requires.join('\n')),
    ),
    ...(component.requiredCommands.length === 0
      ? []
      : section(
          'Required commands',
          indent(
            `Install these yourself; clonk never installs them.\n${component.requiredCommands.join('\n')}`,
          ),
        )),
    ...section('Presets', indent(presets)),
    ...section('Changes', indent(changes.join('\n'))),
  ]
    .join('\n')
    .trimEnd();
}

/** One line per component, grouped by kind, for `clonk info` with no argument. */
export function renderCatalogListing(catalog: Catalog, fmt: Formatter = plainFormatter()): string {
  const lines: string[] = [fmt.heading('clonk components'), ''];
  for (const kind of KINDS) {
    const components = catalog.byKind(kind);
    if (components.length === 0) continue;
    lines.push(fmt.label(KIND_TITLES[kind]));
    // Dim word by word so the styling survives the table's line wrapping.
    const dimmed = (text: string) => text.split(/\s+/).map(fmt.dim).join(' ');
    const rows = components.map((c) => [`  ${fmt.heading(c.id)}`, dimmed(c.summary)]);
    lines.push(fmt.table(rows));
    lines.push('');
  }
  lines.push(fmt.dim('Tip: run `clonk info <component>` for details.'));
  return lines.join('\n');
}
