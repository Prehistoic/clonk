import { type Catalog, loadCatalog } from '../core/catalog.js';
import { type FileHealth, inspectProject } from '../core/state.js';
import { type CommandIO, NOT_INITIALISED, defaultIO } from './io.js';

const ORDER: FileHealth[] = ['clean', 'outdated', 'modified', 'conflicted', 'missing'];

/** Implements `clonk status`: a short readiness summary with one suggested next step. */
export async function runStatus(
  projectRoot: string,
  options: { clonkVersion: string; catalog?: Catalog; io?: CommandIO },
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
  const { manifest, config, files } = result.state;

  const counts = new Map<FileHealth, number>();
  for (const file of files) counts.set(file.health, (counts.get(file.health) ?? 0) + 1);
  const files_ = ORDER.filter((h) => counts.has(h))
    .map((h) => `${String(counts.get(h))} ${h}`)
    .join(', ');

  const lines = [
    `clonk ${options.clonkVersion} (project set up with ${manifest.clonkVersion})`,
    `preset:  ${config?.preset ?? 'unknown'}`,
    `profile: ${config?.profile ?? 'unknown'}`,
    `stack:   ${config?.stack ?? 'none'}`,
    `scm:     ${config?.scm ?? 'unknown'}`,
    `files:   ${String(files.length)} tracked (${files_ === '' ? 'none' : files_})`,
    '',
    nextStep(counts, result.state.configProblem !== null),
  ];
  io.out(lines.join('\n'));
  return 0;
}

function nextStep(counts: Map<FileHealth, number>, configProblem: boolean): string {
  const has = (h: FileHealth) => (counts.get(h) ?? 0) > 0;
  if (has('missing') || configProblem) return 'Next: run `clonk doctor` to see what is wrong.';
  if (has('conflicted'))
    return 'Next: run `clonk diff` to review files that you and the templates both changed.';
  if (has('modified') || has('outdated'))
    return 'Next: run `clonk diff` to review what differs from the templates.';
  return 'Next: nothing to do. Everything is in sync.';
}
