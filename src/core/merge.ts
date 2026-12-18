import { diff3Merge } from 'node-diff3';

/* ---------------------------------------------------------------- text */

export interface TextMergeResult {
  /** The merged text. Where both sides changed the same lines, it holds conflict markers. */
  text: string;
  /** Number of conflicting regions. Zero means the merge was clean. */
  conflicts: number;
}

export interface MergeLabels {
  local: string;
  next: string;
}

/**
 * Three-way line merge: `base` is what clonk installed, `local` is what is on disk now and `next`
 * is the new template. Changes on only one side apply cleanly; identical changes on both sides
 * collapse into one; overlapping different changes become conflict markers.
 */
export function mergeText(
  base: string,
  local: string,
  next: string,
  labels: MergeLabels = { local: 'yours', next: 'clonk' },
): TextMergeResult {
  const regions = diff3Merge(local.split('\n'), base.split('\n'), next.split('\n'), {
    excludeFalseConflicts: true,
  });
  const lines: string[] = [];
  let conflicts = 0;
  for (const region of regions) {
    if (region.ok !== undefined) {
      lines.push(...region.ok);
    } else {
      conflicts++;
      lines.push(`<<<<<<< ${labels.local}`, ...region.conflict.a, '=======', ...region.conflict.b);
      lines.push(`>>>>>>> ${labels.next}`);
    }
  }
  return { text: lines.join('\n'), conflicts };
}

/* ---------------------------------------------------------------- JSON */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface JsonMergeResult {
  value: Json | undefined;
  /** Paths where both sides changed the same value differently. The local value was kept there. */
  conflicts: string[];
}

function isObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function jsonEqual(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => jsonEqual(item, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length && keys.every((k) => k in b && jsonEqual(a[k], b[k]))
    );
  }
  return false;
}

function includesJson(list: readonly Json[], item: Json): boolean {
  return list.some((candidate) => jsonEqual(candidate, item));
}

function mergeArrays(base: readonly Json[], local: readonly Json[], next: readonly Json[]): Json[] {
  // Arrays here are sets of entries (permission rules, hook definitions), so order is not a conflict.
  const result = local.filter((item) => !(includesJson(base, item) && !includesJson(next, item)));
  for (const item of next) {
    if (!includesJson(base, item) && !includesJson(result, item)) result.push(item);
  }
  return result;
}

function mergeValue(
  base: Json | undefined,
  local: Json | undefined,
  next: Json | undefined,
  path: string,
  conflicts: string[],
): Json | undefined {
  if (jsonEqual(local, next)) return local;
  if (jsonEqual(local, base)) return next; // the user did not touch it
  if (jsonEqual(next, base)) return local; // the template did not change it

  if (next === undefined && Array.isArray(local) && Array.isArray(base)) {
    // The template dropped the whole list: remove what it had added, keep what you added.
    const rest = mergeArrays(base, local, []);
    return rest.length === 0 ? undefined : rest;
  }
  if (isObject(local) && isObject(next)) {
    const baseObject = isObject(base) ? base : {};
    const keys = [...Object.keys(local), ...Object.keys(next).filter((k) => !(k in local))];
    const merged: { [key: string]: Json } = {};
    for (const key of keys) {
      const child = mergeValue(baseObject[key], local[key], next[key], `${path}.${key}`, conflicts);
      if (child !== undefined) merged[key] = child;
    }
    return merged;
  }
  if (Array.isArray(local) && Array.isArray(next)) {
    return mergeArrays(Array.isArray(base) ? base : [], local, next);
  }

  conflicts.push(path === '' ? '(root)' : path.replace(/^\./, ''));
  return local;
}

/**
 * Three-way merge of two JSON documents derived from `base`, by key rather than by line, so a
 * user's extra permissions and hooks survive an upgrade. Conflicts keep the user's value.
 */
export function mergeJson3(
  base: Json | undefined,
  local: Json | undefined,
  next: Json | undefined,
): JsonMergeResult {
  const conflicts: string[] = [];
  const value = mergeValue(base, local, next, '', conflicts);
  return { value, conflicts };
}

/**
 * Additive merge for `init` into an existing file: everything the user has stays, and anything the
 * template adds is added. Where both define the same scalar differently, the user's value wins
 * and the path is reported.
 */
export function mergeJsonAdditive(existing: Json, desired: Json): JsonMergeResult {
  return mergeJson3(undefined, existing, desired);
}

/* ------------------------------------------------- managed Markdown sections */

const SECTION_ID = /^[a-z0-9][a-z0-9-]*$/;

/** `html` markers suit Markdown files; `hash` markers suit files with `#` comments, like .gitignore. */
export type SectionStyle = 'html' | 'hash';

function markers(id: string, style: SectionStyle): { begin: string; end: string } {
  if (!SECTION_ID.test(id)) throw new Error(`invalid section id '${id}'`);
  return style === 'html'
    ? { begin: `<!-- clonk:begin ${id} -->`, end: `<!-- clonk:end ${id} -->` }
    : { begin: `# clonk:begin ${id}`, end: `# clonk:end ${id}` };
}

function locate(
  content: string,
  id: string,
  style: SectionStyle,
): { start: number; end: number } | null {
  const { begin, end } = markers(id, style);
  const start = content.indexOf(begin);
  if (start === -1) {
    if (content.includes(end))
      throw new Error(`section '${id}' has an end marker but no begin marker`);
    return null;
  }
  if (content.indexOf(begin, start + begin.length) !== -1) {
    throw new Error(`section '${id}' appears more than once`);
  }
  const close = content.indexOf(end, start + begin.length);
  if (close === -1) throw new Error(`section '${id}' has a begin marker but no end marker`);
  return { start, end: close + end.length };
}

/** Returns the body of a managed section, or null if the file has none. */
export function readManagedSection(
  content: string,
  id: string,
  style: SectionStyle = 'html',
): string | null {
  const found = locate(content, id, style);
  if (found === null) return null;
  const { begin, end } = markers(id, style);
  return content.slice(found.start + begin.length, found.end - end.length).replace(/^\n|\n$/g, '');
}

/**
 * Adds or replaces a clearly marked section in a file the user owns (CLAUDE.md, .gitignore),
 * leaving everything outside the markers untouched.
 */
export function upsertManagedSection(
  content: string,
  id: string,
  body: string,
  style: SectionStyle = 'html',
): string {
  const { begin, end } = markers(id, style);
  const block = `${begin}\n${body}\n${end}`;
  const found = locate(content, id, style);
  if (found !== null) return content.slice(0, found.start) + block + content.slice(found.end);
  if (content === '') return `${block}\n`;
  const separator = content.endsWith('\n\n') ? '' : content.endsWith('\n') ? '\n' : '\n\n';
  return `${content}${separator}${block}\n`;
}

export function removeManagedSection(
  content: string,
  id: string,
  style: SectionStyle = 'html',
): string {
  const found = locate(content, id, style);
  if (found === null) return content;
  const before = content.slice(0, found.start).replace(/\n+$/, '\n');
  const after = content.slice(found.end).replace(/^\n+/, '');
  return before === '\n' ? after : before + (after === '' ? '' : `\n${after}`);
}
