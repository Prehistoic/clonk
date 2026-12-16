import { type Catalog, loadCatalog } from '../core/catalog.js';
import {
  type Resolution,
  type UpgradeItem,
  type UpgradePlan,
  applyUpgrade,
  planUpgrade,
} from '../core/upgrade.js';
import { InstallError } from '../core/install.js';
import { unifiedDiff } from '../core/unified-diff.js';
import { CANCEL, type Prompter } from '../ui/prompter.js';
import { EXIT_CANCELLED } from './init.js';
import { type CommandIO, NOT_INITIALISED, defaultIO } from './io.js';

const LABELS: Record<UpgradeItem['action'], string> = {
  update: 'update',
  merge: 'merge',
  conflict: 'conflict',
  restore: 'restore',
  add: 'add',
  untrack: 'untrack',
};

/** The plan as plain text, one line per file, plus what is being left alone. */
export function renderUpgradePlan(plan: UpgradePlan): string {
  const width = Math.max(0, ...plan.items.map((i) => LABELS[i.action].length));
  const lines = plan.items.map((item) => {
    const reason = item.reason === undefined ? '' : `  (${item.reason})`;
    return `${LABELS[item.action].padEnd(width)}  ${item.path}${reason}`;
  });
  if (plan.kept.length > 0) {
    lines.push('', `Left alone because you changed them: ${plan.kept.join(', ')}`);
  }
  if (plan.pinned.length > 0) {
    lines.push('', `Pinned in .clonk/overrides.json: ${plan.pinned.join(', ')}`);
  }
  for (const note of plan.notes) lines.push('', note);
  return lines.join('\n');
}

export interface UpgradeOptions {
  projectRoot: string;
  clonkVersion: string;
  catalog?: Catalog;
  /** Required unless dryRun: upgrade never writes without a person confirming. */
  prompter?: Prompter;
  dryRun?: boolean;
  io?: CommandIO;
}

/** Implements `clonk upgrade [--dry-run]`. Returns the process exit code. */
export async function runUpgrade(options: UpgradeOptions): Promise<number> {
  const io = options.io ?? defaultIO;
  const catalog = options.catalog ?? (await loadCatalog());
  let planned;
  try {
    planned = await planUpgrade(options.projectRoot, catalog);
  } catch (error) {
    io.err(`clonk: ${(error as Error).message}`);
    return 1;
  }
  if (planned.status === 'not-initialised') {
    io.err(NOT_INITIALISED);
    return 1;
  }
  if (planned.status === 'broken') {
    io.err(
      `clonk: cannot upgrade because the install records are damaged: ${planned.reason}. Run \`clonk doctor\`.`,
    );
    return 1;
  }
  const plan = planned.plan;

  if (plan.items.length === 0) {
    io.out('Already up to date.');
    const rest = renderUpgradePlan(plan).trim();
    if (rest !== '') io.out(rest);
    return 0;
  }

  if (options.dryRun === true) {
    io.out(renderUpgradePlan(plan));
    const conflicts = plan.items.filter((i) => i.action === 'conflict').length;
    io.out(
      conflicts > 0
        ? `\nDry run: nothing was changed. ${String(conflicts)} conflict(s) would ask you what to do.`
        : '\nDry run: nothing was changed.',
    );
    return 0;
  }

  const prompter = options.prompter;
  if (prompter === undefined) {
    io.err('clonk: `clonk upgrade` is interactive. Use --dry-run to preview without a terminal.');
    return 1;
  }

  prompter.intro('clonk upgrade');
  prompter.note(renderUpgradePlan(plan), 'Planned changes');

  const resolutions = new Map<string, Resolution>();
  for (const item of plan.items.filter((i) => i.action === 'conflict')) {
    const answer = await askResolution(prompter, item);
    if (answer === CANCEL) {
      prompter.cancelled('Nothing was changed.');
      return EXIT_CANCELLED;
    }
    resolutions.set(item.path, answer);
  }

  const go = await prompter.confirm({ message: 'Apply these changes?', initial: true });
  if (go === CANCEL || !go) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }

  const spinner = prompter.spinner();
  spinner.start('Upgrading');
  try {
    const result = await applyUpgrade(options.projectRoot, plan, {
      clonkVersion: options.clonkVersion,
      resolutions,
    });
    spinner.stop(`Upgraded ${String(result.written.length + result.untracked.length)} file(s)`);
    prompter.outro(
      `Backup ${result.backupId} holds the previous state in .clonk/backups/.` +
        (result.keptMine.length > 0 ? ` Kept your version of: ${result.keptMine.join(', ')}.` : ''),
    );
    return 0;
  } catch (error) {
    spinner.fail('Nothing was changed');
    prompter.error(
      error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
    );
    return 1;
  }
}

async function askResolution(
  prompter: Prompter,
  item: UpgradeItem,
): Promise<Resolution | typeof CANCEL> {
  if (item.newContent !== null && item.markerContent !== null) {
    const diff = unifiedDiff(item.markerContent, item.newContent, {
      oldLabel: `merged/${item.path}`,
      newLabel: `new-template/${item.path}`,
    });
    if (diff !== '')
      prompter.note(diff.trimEnd(), `${item.path}: what taking the new version changes`);
  }
  const choices: { value: Resolution; label: string; hint?: string }[] = [
    { value: 'mine', label: 'Keep my version', hint: 'the file is not touched' },
  ];
  if (item.newContent !== null) {
    choices.push({
      value: 'theirs',
      label: 'Take the new version',
      hint: 'your file is backed up first',
    });
  }
  if (item.markerContent !== null) {
    choices.push({
      value: 'markers',
      label: 'Write conflict markers',
      hint: 'resolve by hand; look for <<<<<<<',
    });
  }
  return prompter.select<Resolution>({
    message: `${item.path} conflicts${item.reason === undefined ? '' : `: ${item.reason}`}`,
    choices,
    initial: 'mine',
  });
}
