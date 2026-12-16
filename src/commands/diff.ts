import { type Catalog, loadCatalog } from '../core/catalog.js';
import { type FileState, inspectProject } from '../core/state.js';
import { unifiedDiff } from '../core/unified-diff.js';
import { type CommandIO, NOT_INITIALISED, defaultIO } from './io.js';

/** JSON artifacts are compared as formatted documents so key order and spacing are not noise. */
function normalise(file: FileState, text: string): string {
  if (file.entry.strategy !== 'json') return text;
  try {
    return `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
  } catch {
    return text;
  }
}

function describe(file: FileState): string[] {
  const lines: string[] = [];
  const base = file.base;
  const local = file.local;
  const next = file.next;
  const yours =
    base !== null && local !== null
      ? unifiedDiff(normalise(file, base), normalise(file, local), {
          oldLabel: `installed/${file.path}`,
          newLabel: `yours/${file.path}`,
        })
      : '';
  const upcoming =
    base !== null && next !== null
      ? unifiedDiff(normalise(file, base), normalise(file, next), {
          oldLabel: `installed/${file.path}`,
          newLabel: `new-template/${file.path}`,
        })
      : '';
  if (yours !== '') lines.push('Your changes since clonk installed it:', yours);
  if (upcoming !== '') lines.push('What the current templates would change:', upcoming);
  if (file.entry.strategy === 'json' && yours !== '') {
    lines.push('(Entries you added to a JSON file are kept when clonk updates it.)');
  }
  return lines;
}

const HEADINGS: Record<FileState['health'], string> = {
  clean: 'clean',
  outdated: 'outdated (a newer template exists; you have not changed it)',
  modified: 'modified (you changed it)',
  conflicted: 'conflicted (you and the templates both changed it)',
  missing: 'missing',
};

/** Implements `clonk diff [path]`. Read-only; returns the exit code. */
export async function runDiff(
  projectRoot: string,
  path: string | undefined,
  options: { catalog?: Catalog; io?: CommandIO } = {},
): Promise<number> {
  const io = options.io ?? defaultIO;
  const result = await inspectProject(projectRoot, options.catalog ?? (await loadCatalog()));
  if (result.status === 'not-initialised') {
    io.err(NOT_INITIALISED);
    return 1;
  }
  if (result.status === 'broken') {
    io.err(`clonk: cannot read the install records: ${result.reason}. Run \`clonk doctor\`.`);
    return 1;
  }

  const files = result.state.files;
  const selected = path === undefined ? files : files.filter((f) => f.path === path);
  if (path !== undefined && selected.length === 0) {
    io.err(`clonk: '${path}' is not managed by clonk.`);
    return 1;
  }

  const changed = selected.filter((f) => f.health !== 'clean');
  if (changed.length === 0) {
    io.out(path === undefined ? 'Everything matches what clonk installed.' : `${path}: clean`);
    return 0;
  }
  const blocks = changed.map((file) => {
    const head = `${file.path}: ${HEADINGS[file.health]}`;
    const body = describe(file);
    return body.length > 0 ? [head, ...body].join('\n') : head;
  });
  io.out(blocks.join('\n\n'));
  return 0;
}
