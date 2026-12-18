import { createFormatter, type Formatter } from '../ui/format.js';
import { FLOW_RENOVATE, FLOW_RULES, type GitFlow } from './config.js';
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

const FLOW_LABELS: Record<GitFlow, string> = {
  main: 'feature to main',
  release: 'feature to release to main',
};

/** Components init offers only for one git flow, mapped to that flow. */
const FLOW_SPECIFIC = new Map<string, GitFlow>([
  ...(Object.entries(FLOW_RULES) as [GitFlow, string][]).map(([flow, id]) => [id, flow] as const),
  ...(Object.entries(FLOW_RENOVATE) as [GitFlow, string][]).map(
    ([flow, id]) => [id, flow] as const,
  ),
  ['ci/github-branch-policy', 'release'],
]);

function flowOf(component: Component): GitFlow | undefined {
  return FLOW_SPECIFIC.get(component.id);
}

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
  const flow = flowOf(component);
  return [
    `# ${component.id}`,
    '',
    `> ${component.summary}`,
    '',
    '[Back to the component catalog](../README.md)',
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
    ...(flow === undefined
      ? []
      : [
          '## Git flow',
          '',
          `Specific to the ${FLOW_LABELS[flow]} git flow: \`clonk init\` only installs or offers it for that choice.`,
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

function anchor(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .trim()
    .replace(/ /g, '-');
}

function notes(component: Component): string {
  const parts: string[] = [];
  if (component.requiredCommands.length > 0) {
    parts.push(`needs ${component.requiredCommands.map((c) => `\`${c}\``).join(', ')}`);
  }
  const flow = flowOf(component);
  if (flow !== undefined) parts.push(`git flow: ${FLOW_LABELS[flow]}`);
  return parts.join('; ');
}

/** The index page listing every component by kind. */
export function renderIndexMarkdown(catalog: Catalog): string {
  const kinds = KINDS.filter((kind) => catalog.byKind(kind).length > 0);
  const lines = [
    '# Component catalog',
    '',
    'Everything clonk can install, with what it does and what it costs. Each name links to a page',
    'with the details; `clonk info <component>` shows the same page in your terminal.',
    '',
    '**How to read the tables**',
    '',
    '- `minimal`, `default` and `custom` are the presets `clonk init` offers; ✓ means the preset',
    '  includes the component and a dash means it does not. `custom` starts from the default set and',
    '  asks which agents, commands, skills, hooks, rules, MCP servers, CI workflows and repository',
    '  files to keep.',
    '- Notes: "needs" lists commands you must install yourself (clonk never installs them, and',
    '  `clonk doctor` checks them). "git flow" marks components that `clonk init` installs or offers',
    '  only for that git flow.',
    '',
    'This directory is generated from the templates. Do not edit it by hand: run `npm run docs`.',
    '',
    '## Contents',
    '',
    ...kinds.map(
      (kind) =>
        `- [${KIND_TITLES[kind]}](#${anchor(KIND_TITLES[kind])}) (${catalog.byKind(kind).length})`,
    ),
    '',
  ];
  for (const kind of kinds) {
    lines.push(
      `## ${KIND_TITLES[kind]}`,
      '',
      '| Component | Summary | minimal | default | custom | Notes |',
      '|---|---|:---:|:---:|:---:|---|',
    );
    for (const c of catalog.byKind(kind)) {
      const marks = PRESETS.map((p) => (c.presets.includes(p) ? '✓' : '–'));
      lines.push(`| [${c.id}](${c.id}.md) | ${c.summary} | ${marks.join(' | ')} | ${notes(c)} |`);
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
