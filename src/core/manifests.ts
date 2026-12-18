import { basename } from 'node:path';

/**
 * Small readers for the dependency files a toolchain declares its tools in. Each returns the set of
 * names the file lists, so "is this tool declared" is a lookup, not a substring search (which
 * would take `"ruff-lsp"` for `"ruff"`, or a word in a comment for a dependency).
 */

/** A Python package name as pip compares it: lowercase, with runs of `-`, `_` and `.` equal. */
function pythonName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

/** The package name at the start of a requirement (`Ruff[x]>=0.6` -> `ruff`), or null. */
export function requirementName(line: string): string | null {
  const name = /^[A-Za-z0-9][A-Za-z0-9._-]*/.exec(line.trim())?.[0];
  return name === undefined ? null : pythonName(name);
}

function requirementsNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const line of text.split('\n')) {
    const name = requirementName(line);
    if (name !== null) names.add(name);
  }
  return names;
}

/** Removes a `#` comment, leaving `#` inside a quoted string alone. */
function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#') return line.slice(0, i);
  }
  return line;
}

/** Every `key = [ ... ]` array of a TOML file with the table it is in; arrays may span lines. */
function tomlArrays(text: string): { table: string; key: string; strings: string[] }[] {
  const arrays: { table: string; key: string; strings: string[] }[] = [];
  let table = '';
  const lines = text.split('\n').map(stripComment);
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim();
    const header = /^\[([^[\]]+)\]$/.exec(line);
    if (header !== null) {
      table = (header[1] ?? '').trim();
      continue;
    }
    const start = /^([A-Za-z0-9_.-]+)\s*=\s*(\[.*)$/.exec(line);
    if (start === null) continue;
    let body = start[2] ?? '';
    const open = () => (body.match(/\[/g) ?? []).length - (body.match(/\]/g) ?? []).length;
    while (open() > 0 && i + 1 < lines.length) body += ` ${(lines[++i] ?? '').trim()}`;
    // Inline tables (`{include-group = "dev"}`) are not names.
    const flat = body.replace(/\{[^}]*\}/g, '');
    const strings = [...flat.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2] ?? '');
    arrays.push({ table, key: start[1] ?? '', strings });
  }
  return arrays;
}

/** Dependencies of pyproject.toml: the `[project]` list, optional and dependency groups, uv, Poetry. */
function pyprojectNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const { table, key, strings } of tomlArrays(text)) {
    const listed =
      (table === 'project' && key === 'dependencies') ||
      table === 'project.optional-dependencies' ||
      table === 'dependency-groups' ||
      (table === 'tool.uv' && key === 'dev-dependencies');
    if (!listed) continue;
    for (const entry of strings) {
      const name = requirementName(entry);
      if (name !== null) names.add(name);
    }
  }
  for (const name of poetryNames(text)) names.add(name);
  return names;
}

/** The dependency tables of Poetry's own format: `[tool.poetry.dependencies]` and its groups. */
const POETRY_TABLE = /^tool\.poetry\.(?:dependencies|dev-dependencies|group\.[^.]+\.dependencies)$/;

/** The names Poetry lists as keys of its dependency tables, or as `[...dependencies.<name>]`. */
function poetryNames(text: string): Set<string> {
  const names = new Set<string>();
  let listed = false;
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).trim();
    const header = /^\[([^[\]]+)\]$/.exec(line);
    if (header !== null) {
      const table = (header[1] ?? '').trim();
      const own =
        /^(tool\.poetry\.(?:dependencies|dev-dependencies|group\.[^.]+\.dependencies))\.([^.]+)$/.exec(
          table,
        );
      listed = POETRY_TABLE.test(table);
      if (own?.[2] !== undefined) names.add(pythonName(own[2].replace(/^["']|["']$/g, '')));
      continue;
    }
    const key = listed ? /^(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_.-]+))\s*=/.exec(line) : null;
    const name = key?.[1] ?? key?.[2] ?? key?.[3];
    if (name !== undefined && name !== 'python') names.add(pythonName(name));
  }
  return names;
}

/** The components of rust-toolchain.toml. */
function rustToolchainNames(text: string): Set<string> {
  return new Set(
    tomlArrays(text)
      .filter((a) => a.table === 'toolchain' && a.key === 'components')
      .flatMap((a) => a.strings),
  );
}

function packageJsonNames(text: string): Set<string> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return new Set();
  }
  const names = new Set<string>();
  if (typeof json !== 'object' || json === null) return names;
  for (const field of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    const group = (json as Record<string, unknown>)[field];
    if (typeof group === 'object' && group !== null) {
      for (const name of Object.keys(group)) names.add(name);
    }
  }
  return names;
}

/** The packages of go.mod's `tool` directives (`go get -tool` writes them). */
function goModNames(text: string): Set<string> {
  const names = new Set<string>();
  let inBlock = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (inBlock) {
      if (line === ')') inBlock = false;
      else if (line !== '') names.add(line);
      continue;
    }
    if (/^tool\s*\($/.test(line)) inBlock = true;
    else {
      const single = /^tool\s+(\S+)$/.exec(line);
      if (single?.[1] !== undefined) names.add(single[1]);
    }
  }
  return names;
}

const READERS: [RegExp, (text: string) => Set<string>][] = [
  [/^requirements[\w.-]*\.txt$/, requirementsNames],
  [/^pyproject\.toml$/, pyprojectNames],
  [/^package\.json$/, packageJsonNames],
  [/^go\.mod$/, goModNames],
  [/^rust-toolchain\.toml$/, rustToolchainNames],
];

function readerFor(file: string): ((text: string) => Set<string>) | undefined {
  const name = basename(file);
  return READERS.find(([pattern]) => pattern.test(name))?.[1];
}

/** True when clonk can tell which names this kind of dependency file lists. */
export function isReadableManifest(file: string): boolean {
  return readerFor(file) !== undefined;
}

/** True when the dependency file's text lists `name` (compared as the file's ecosystem does). */
export function listsName(file: string, text: string, name: string): boolean {
  const reader = readerFor(file);
  if (reader === undefined) return false;
  const wanted = /\.txt$|pyproject\.toml$/.test(file) ? pythonName(name) : name;
  return reader(text).has(wanted);
}

/**
 * Adds the lines that are not there yet to a dependency file's content, or creates the content
 * when the file does not exist (`current` is null). A package that is already listed, at any
 * version, is left as the project has it. Returns null when there is nothing to add.
 */
export function addLines(current: string | null, lines: readonly string[]): string | null {
  const text = current ?? '';
  const have = requirementsNames(text);
  const missing = lines.filter((line) => {
    const name = requirementName(line);
    return name === null || !have.has(name);
  });
  if (missing.length === 0) return null;
  const header = text === '' ? '# Development tools, declared by clonk.\n' : '';
  const sep = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${sep}${header}${missing.join('\n')}\n`;
}
