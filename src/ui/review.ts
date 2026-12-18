import pc from 'picocolors';
import type { PlannedChange } from '../core/install.js';

type Painter = (text: string) => string;

interface Style {
  /** Used for the detail text after the path. */
  detail: Painter;
  create: Painter;
  merge: Painter;
  update: Painter;
  unchanged: Painter;
  keep: Painter;
  overwrite: Painter;
}

const KINDS = ['create', 'merge', 'update', 'unchanged', 'keep', 'overwrite'] as const;

const plain: Painter = (text) => text;
const PLAIN_STYLE: Style = {
  detail: plain,
  create: plain,
  merge: plain,
  update: plain,
  unchanged: plain,
  keep: plain,
  overwrite: plain,
};
const COLOR_STYLE: Style = {
  detail: pc.dim,
  create: pc.green,
  merge: pc.cyan,
  update: pc.cyan,
  unchanged: pc.dim,
  keep: pc.yellow,
  overwrite: pc.red,
};

/**
 * A dependency file that the install command (`npm install`, `uv add`, `go get`) writes, not
 * clonk. It is not part of the plan, so it is listed for information after the planned files.
 */
export interface ExternalFile {
  path: string;
  exists: boolean;
}

const EXTERNAL_DETAIL = 'manifest with required tools (on install)';

export interface ReviewOptions {
  external?: readonly ExternalFile[];
  overwrite?: ReadonlySet<string>;
  /** Terminal width; long lines drop their detail rather than wrap. Defaults to 80. */
  width?: number;
  color?: boolean;
}

type Kind = (typeof KINDS)[number];

function label(change: PlannedChange, overwrite: ReadonlySet<string>): Kind {
  switch (change.action) {
    case 'create':
      return 'create';
    case 'unchanged':
      return 'unchanged';
    case 'update':
      return change.strategy === 'json' || change.strategy === 'lines' ? 'merge' : 'update';
    case 'conflict':
      return overwrite.has(change.path) ? 'overwrite' : 'keep';
  }
}

function detail(change: PlannedChange, kind: Kind): string {
  if (change.strategy === 'lines') return 'manifest with required tools';
  if (kind === 'keep') return change.reason ?? 'kept as it is';
  if (kind === 'overwrite') return 'your version is backed up first';
  if (kind === 'merge') {
    const kept = change.keptDifferences.length;
    return kept === 0
      ? 'your entries are kept'
      : `your entries are kept (${kept} of your values win)`;
  }
  if (kind === 'update' && change.strategy === 'section') return 'managed section only';
  if (kind === 'unchanged') return 'already up to date';
  return change.components.join(', ');
}

function externalRows(files: readonly ExternalFile[] = []) {
  return files.map((file) => ({
    kind: (file.exists ? 'merge' : 'create') as Kind,
    path: file.path,
    text: EXTERNAL_DETAIL,
  }));
}

/**
 * The review screen: one line per file, saying what will happen to it. Plain text unless colour is
 * requested, so tests can assert on it exactly.
 */
export function renderReview(
  changes: readonly PlannedChange[],
  options: ReviewOptions = {},
): string {
  const overwrite = options.overwrite ?? new Set<string>();
  const width = options.width ?? 80;
  const style = options.color === true ? COLOR_STYLE : PLAIN_STYLE;
  const labelWidth = Math.max(...KINDS.map((k) => k.length));
  const rows = [
    ...changes.map((change) => {
      const kind = label(change, overwrite);
      return { kind, path: change.path, text: detail(change, kind) };
    }),
    ...externalRows(options.external),
  ];
  const pathWidth = Math.min(
    Math.max(0, ...rows.map((r) => r.path.length)),
    Math.max(20, width - labelWidth - 6),
  );

  return rows
    .map(({ kind, path, text }) => {
      const head = `${style[kind](kind.padEnd(labelWidth))}  ${path.padEnd(pathWidth)}`;
      const visible = labelWidth + 2 + pathWidth;
      // Drop the detail when it would not fit, instead of wrapping and breaking the columns.
      return visible + 2 + text.length <= width ? `${head}  ${style.detail(text)}` : head.trimEnd();
    })
    .join('\n');
}

/** A one-line count like "3 to create, 1 to merge, 1 unchanged". */
export function summariseChanges(
  changes: readonly PlannedChange[],
  overwrite: ReadonlySet<string>,
  external: readonly ExternalFile[] = [],
): string {
  const counts = new Map<string, number>();
  const kinds = [
    ...changes.map((change) => label(change, overwrite)),
    ...externalRows(external).map((row) => row.kind),
  ];
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const words: Record<string, string> = {
    create: 'to create',
    merge: 'to merge',
    update: 'to update',
    unchanged: 'unchanged',
    keep: 'kept as they are',
    overwrite: 'to overwrite',
  };
  return [...counts].map(([kind, n]) => `${n} ${words[kind] ?? kind}`).join(', ');
}
