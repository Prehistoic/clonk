import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Json } from './merge.js';
import { templatesDir } from './paths.js';
import { assertSafeRelativePath } from './safe-path.js';

export const KINDS = [
  'core',
  'agent',
  'command',
  'skill',
  'hook',
  'stack',
  'rule',
  'mcp',
  'ci',
  'repo-file',
  'scm-file',
  'user',
] as const;
export type Kind = (typeof KINDS)[number];

export const PRESETS = ['minimal', 'default', 'custom'] as const;
export type Preset = (typeof PRESETS)[number];

export interface ComponentFile {
  /** Project-relative POSIX path the file is installed at. */
  path: string;
  content: string;
  executable: boolean;
}

export interface Component {
  /** `<kind>/<name>`, for example `command/review`. */
  id: string;
  kind: Kind;
  name: string;
  summary: string;
  description: string;
  whenToUse: string;
  tradeoffs: string;
  requires: string[];
  /** Commands that must be on the PATH for the component to work; `clonk doctor` checks them. */
  requiredCommands: string[];
  presets: Preset[];
  /** Components that write the same file as this one; at most one of them may be installed. */
  exclusiveWith: string[];
  /** JSON fragments merged additively into shared files such as `.claude/settings.json`. */
  merge: Record<string, Json>;
  /** Body of a clonk-managed section in CLAUDE.md, if the component adds one. */
  claudeMd: string | null;
  /** Lines this component adds to the clonk-managed section of .gitignore. */
  gitignore: string[];
  files: ComponentFile[];
  /** Every project file the component creates or changes. Computed, never hand-written. */
  touches: string[];
}

export class CatalogError extends Error {
  constructor(public readonly issues: string[]) {
    super(`invalid component catalog:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'CatalogError';
  }
}

const METADATA_KEYS = new Set([
  'summary',
  'description',
  'whenToUse',
  'tradeoffs',
  'requires',
  'requiredCommands',
  'presets',
  'exclusiveWith',
  'merge',
  'gitignore',
]);
const NAME = /^[a-z0-9][a-z0-9-]*$/;
/** A command name only, never a path or shell syntax: doctor passes it to `command -v`. */
const COMMAND_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** Where a kind of component is allowed to put files. Undefined means no restriction. */
const PATH_RULES: Partial<Record<Kind, (path: string, name: string) => boolean>> = {
  command: (p) => /^\.claude\/commands\/[^/]+\.md$/.test(p),
  agent: (p) => /^\.claude\/agents\/[^/]+\.md$/.test(p),
  skill: (p, name) => p.startsWith(`.claude/skills/${name}/`),
  rule: (p) => /^\.claude\/rules\/[^/]+\.md$/.test(p),
  hook: (p) =>
    p.startsWith('.claude/hooks/') || p === '.claude/statusline.sh' || p === '.betterleaks.toml',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function frontmatter(content: string): Record<string, unknown> | null {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(content);
  if (match === null) return null;
  try {
    const parsed: unknown = parse(match[1] ?? '');
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readFilesRecursive(dir: string, prefix = ''): Promise<ComponentFile[]> {
  const files: ComponentFile[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await readFilesRecursive(join(dir, entry.name), relative)));
    } else if (entry.isFile()) {
      const info = await stat(join(dir, entry.name));
      files.push({
        path: relative,
        content: await readFile(join(dir, entry.name), 'utf8'),
        executable: (info.mode & 0o111) !== 0,
      });
    } else {
      throw new Error(`'${relative}' is not a regular file or directory`);
    }
  }
  return files;
}

function requireText(meta: Record<string, unknown>, key: string, issues: string[]): string {
  const value = meta[key];
  if (typeof value !== 'string' || value.trim() === '') {
    issues.push(`${key} is required and must be non-empty text`);
    return '';
  }
  return value.trim();
}

function checkPayloadFrontmatter(component: Component, issues: string[]): void {
  for (const file of component.files) {
    if (!file.path.endsWith('.md')) continue;
    const isCommand = component.kind === 'command';
    const isAgent = component.kind === 'agent';
    const isSkillEntry = component.kind === 'skill' && file.path.endsWith('/SKILL.md');
    if (!isCommand && !isAgent && !isSkillEntry) continue;

    const meta = frontmatter(file.content);
    if (meta === null) {
      issues.push(`${file.path} needs YAML frontmatter`);
      continue;
    }
    const required = isCommand ? ['description'] : ['name', 'description'];
    for (const key of required) {
      if (typeof meta[key] !== 'string' || meta[key] === '') {
        issues.push(`${file.path} frontmatter is missing '${key}'`);
      }
    }
    if ((isAgent || isSkillEntry) && meta['name'] !== component.name) {
      issues.push(`${file.path} frontmatter name must be '${component.name}'`);
    }
  }
}

async function loadComponent(dir: string, kindName: string, nameName: string): Promise<Component> {
  const issues: string[] = [];
  const id = `${kindName}/${nameName}`;

  if (!(KINDS as readonly string[]).includes(kindName)) issues.push(`unknown kind '${kindName}'`);
  if (!NAME.test(nameName))
    issues.push(`name '${nameName}' must be lower-case letters, digits and dashes`);
  const kind = kindName as Kind;

  let meta: Record<string, unknown> = {};
  try {
    const parsed: unknown = parse(await readFile(join(dir, 'component.yaml'), 'utf8'));
    if (isRecord(parsed)) meta = parsed;
    else issues.push('component.yaml must be a mapping');
  } catch (error) {
    issues.push(
      `cannot read component.yaml: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  for (const key of Object.keys(meta)) {
    if (!METADATA_KEYS.has(key)) issues.push(`unknown key '${key}' in component.yaml`);
  }

  const summary = requireText(meta, 'summary', issues);
  if (summary.includes('\n') || summary.length > 100) {
    issues.push('summary must be a single line of at most 100 characters');
  }
  const description = requireText(meta, 'description', issues);
  const whenToUse = requireText(meta, 'whenToUse', issues);
  const tradeoffs = requireText(meta, 'tradeoffs', issues);

  const requires = meta['requires'] ?? [];
  if (!Array.isArray(requires) || requires.some((r) => typeof r !== 'string' || r === '')) {
    issues.push('requires must be a list of non-empty strings');
  }
  const requiredCommands = meta['requiredCommands'] ?? [];
  if (
    !Array.isArray(requiredCommands) ||
    requiredCommands.some((c) => typeof c !== 'string' || !COMMAND_NAME.test(c))
  ) {
    issues.push('requiredCommands must be a list of command names (letters, digits, . _ + -)');
  }
  const presets = meta['presets'] ?? [];
  if (
    !Array.isArray(presets) ||
    presets.some((p) => !(PRESETS as readonly unknown[]).includes(p))
  ) {
    issues.push(`presets must be a list drawn from: ${PRESETS.join(', ')}`);
  }

  const exclusiveWith = meta['exclusiveWith'] ?? [];
  if (
    !Array.isArray(exclusiveWith) ||
    exclusiveWith.some((r) => typeof r !== 'string' || r === '' || r === id)
  ) {
    issues.push('exclusiveWith must be a list of other component ids');
  }

  const merge: Record<string, Json> = {};
  const rawMerge = meta['merge'] ?? {};
  if (!isRecord(rawMerge)) {
    issues.push('merge must be a mapping of file path to JSON fragment');
  } else {
    for (const [path, fragment] of Object.entries(rawMerge)) {
      try {
        assertSafeRelativePath(path);
      } catch (error) {
        issues.push(`merge target: ${(error as Error).message}`);
        continue;
      }
      if (!isRecord(fragment)) issues.push(`merge fragment for '${path}' must be a mapping`);
      else merge[path] = fragment as Json;
    }
  }

  const gitignore = meta['gitignore'] ?? [];
  if (
    !Array.isArray(gitignore) ||
    gitignore.some((line) => typeof line !== 'string' || line.trim() === '' || line.includes('\n'))
  ) {
    issues.push('gitignore must be a list of single-line patterns');
  }

  let files: ComponentFile[] = [];
  const filesDir = join(dir, 'files');
  try {
    files = await readFilesRecursive(filesDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      issues.push(`cannot read files/: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  let claudeMd: string | null = null;
  try {
    claudeMd = (await readFile(join(dir, 'claude-md.md'), 'utf8')).trim();
    if (claudeMd === '') issues.push('claude-md.md is empty');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      issues.push(
        `cannot read claude-md.md: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const ignoreLines = Array.isArray(gitignore) ? (gitignore as string[]) : [];
  if (
    files.length === 0 &&
    Object.keys(merge).length === 0 &&
    claudeMd === null &&
    ignoreLines.length === 0
  ) {
    issues.push('installs nothing: add files/, a merge fragment, claude-md.md or gitignore lines');
  }

  const rule = PATH_RULES[kind];
  for (const file of files) {
    try {
      assertSafeRelativePath(file.path);
    } catch (error) {
      issues.push((error as Error).message);
      continue;
    }
    if (file.path === '.clonk' || file.path.startsWith('.clonk/')) {
      issues.push(`${file.path} is inside .clonk/, which clonk reserves for its own state`);
    }
    if (rule !== undefined && !rule(file.path, nameName)) {
      issues.push(`${file.path} is not an allowed location for a ${kind} component`);
    }
  }

  const touches = [
    ...new Set([
      ...files.map((f) => f.path),
      ...Object.keys(merge),
      ...(claudeMd === null ? [] : ['CLAUDE.md']),
      ...(ignoreLines.length === 0 ? [] : ['.gitignore']),
    ]),
  ].sort();

  const component: Component = {
    id,
    kind,
    name: nameName,
    summary,
    description,
    whenToUse,
    tradeoffs,
    requires: Array.isArray(requires) ? (requires as string[]) : [],
    requiredCommands: Array.isArray(requiredCommands) ? (requiredCommands as string[]) : [],
    presets: Array.isArray(presets) ? (presets as Preset[]) : [],
    exclusiveWith: Array.isArray(exclusiveWith) ? (exclusiveWith as string[]) : [],
    merge,
    claudeMd,
    gitignore: ignoreLines,
    files,
    touches,
  };
  checkPayloadFrontmatter(component, issues);

  if (issues.length > 0) throw new CatalogError(issues.map((issue) => `${id}: ${issue}`));
  return component;
}

export interface Catalog {
  components: Component[];
  get(id: string): Component | undefined;
  byKind(kind: Kind): Component[];
  /** Resolves `kind/name` exactly, or a bare name when it is unique. */
  find(query: string): Component | undefined;
  /** Ids that contain the query, for "did you mean" messages. */
  suggest(query: string): string[];
}

export function createCatalog(components: Component[]): Catalog {
  return {
    components,
    get: (id) => components.find((c) => c.id === id),
    byKind: (kind) => components.filter((c) => c.kind === kind),
    find(query) {
      const exact = components.find((c) => c.id === query);
      if (exact !== undefined) return exact;
      const byName = components.filter((c) => c.name === query);
      return byName.length === 1 ? byName[0] : undefined;
    },
    suggest(query) {
      const q = query.toLowerCase();
      return components.filter((c) => c.id.includes(q)).map((c) => c.id);
    },
  };
}

async function subdirectories(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/**
 * Loads and validates every component under `<templates>/components/<kind>/<name>/`.
 * All problems across the catalog are reported together in one CatalogError.
 */
export async function loadCatalog(dir: string = templatesDir()): Promise<Catalog> {
  const root = join(dir, 'components');
  const components: Component[] = [];
  const issues: string[] = [];

  for (const kind of await subdirectories(root)) {
    for (const name of await subdirectories(join(root, kind))) {
      try {
        components.push(await loadComponent(join(root, kind, name), kind, name));
      } catch (error) {
        if (error instanceof CatalogError) issues.push(...error.issues);
        else throw error;
      }
    }
  }

  const byId = new Map(components.map((c) => [c.id, c]));
  for (const component of components) {
    for (const other of component.exclusiveWith) {
      if (!(byId.get(other)?.exclusiveWith ?? []).includes(component.id))
        issues.push(`${component.id}: exclusiveWith '${other}' must exist and list it back`);
    }
  }

  // A file has one owner, except among components that declare each other exclusive.
  const owners = new Map<string, Component>();
  for (const component of components) {
    for (const file of component.files) {
      const owner = owners.get(file.path);
      if (owner !== undefined && !component.exclusiveWith.includes(owner.id))
        issues.push(`${component.id}: ${file.path} is also installed by ${owner.id}`);
      else owners.set(file.path, component);
    }
  }

  if (issues.length > 0) throw new CatalogError(issues);
  return createCatalog(components);
}
