import { type Catalog, loadCatalog } from '../core/catalog.js';
import { listBackups, restoreBackup } from '../core/backup.js';
import { InstallError } from '../core/install.js';
import {
  applyDelete,
  applyRepair,
  backupProject,
  planDelete,
  planRepair,
  type RepairPlan,
} from '../core/maintenance.js';
import { CANCEL, type Prompter } from '../ui/prompter.js';
import { EXIT_CANCELLED } from './init.js';
import { type CommandIO, NOT_INITIALISED, defaultIO } from './io.js';

interface Common {
  projectRoot: string;
  clonkVersion: string;
  io?: CommandIO;
}

function failure(prompter: Prompter, error: unknown): number {
  prompter.error(
    error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
  );
  return 1;
}

/** `clonk backup`: snapshot everything clonk tracks. Only adds a backup, so it needs no prompt. */
export async function runBackup(options: Common): Promise<number> {
  const io = options.io ?? defaultIO;
  const result = await backupProject(options.projectRoot, options.clonkVersion);
  if (result === null) {
    io.err(NOT_INITIALISED);
    return 1;
  }
  io.out(`Backed up ${String(result.files)} file(s) as ${result.id} in .clonk/backups/.`);
  return 0;
}

/** `clonk restore [id] [--list]`. */
export async function runRestore(
  options: Common & { id?: string; list?: boolean; prompter?: Prompter },
): Promise<number> {
  const io = options.io ?? defaultIO;
  const listing = await listBackups(options.projectRoot);
  for (const bad of listing.invalid) io.err(`clonk: backup ${bad.id} is unreadable: ${bad.reason}`);

  if (options.list === true) {
    if (listing.backups.length === 0) io.out('No backups yet.');
    for (const b of listing.backups) {
      io.out(
        `${b.id}  ${b.label.padEnd(8)}  ${String(b.files.length)} file(s)  clonk ${b.clonkVersion}`,
      );
    }
    return 0;
  }
  const prompter = options.prompter;
  if (prompter === undefined) {
    io.err('clonk: `clonk restore` is interactive. Use --list to see backups without a terminal.');
    return 1;
  }
  prompter.intro('clonk restore');
  if (listing.backups.length === 0) {
    prompter.error('There are no backups to restore.');
    return 1;
  }
  let id = options.id;
  if (id === undefined) {
    const chosen = await prompter.select<string>({
      message: 'Which backup do you want to go back to?',
      choices: listing.backups.map((b) => ({
        value: b.id,
        label: b.id,
        hint: `${b.label}, ${String(b.files.length)} file(s)`,
      })),
    });
    if (chosen === CANCEL) {
      prompter.cancelled('Nothing was changed.');
      return EXIT_CANCELLED;
    }
    id = chosen;
  }
  const meta = listing.backups.find((b) => b.id === id);
  if (meta === undefined) {
    prompter.error(`No backup named '${id}'. Run \`clonk restore --list\`.`);
    return 1;
  }
  prompter.note(
    meta.files.map((f) => `${f.existed ? 'restore' : 'remove '}  ${f.path}`).join('\n'),
    `Backup ${meta.id} (${meta.label})`,
  );
  const ok = await prompter.confirm({
    message: 'Put these files back as they were? Current versions are backed up first.',
    initial: false,
  });
  if (ok === CANCEL || !ok) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }
  try {
    const result = await restoreBackup(options.projectRoot, meta.id, {
      clonkVersion: options.clonkVersion,
    });
    prompter.outro(
      `Restored ${String(result.restored.length)} file(s), removed ${String(result.removed.length)}.` +
        (result.safetyBackupId === null ? '' : ` Undo with backup ${result.safetyBackupId}.`),
    );
    return 0;
  } catch (error) {
    return failure(prompter, error);
  }
}

/** `clonk repair [--dry-run]`: rebuild lost install records, or restore missing tracked files. */
export async function runRepair(
  options: Common & { catalog?: Catalog; prompter?: Prompter; dryRun?: boolean },
): Promise<number> {
  const io = options.io ?? defaultIO;
  const catalog = options.catalog ?? (await loadCatalog());
  const plan = await planRepair(options.projectRoot, catalog);
  if (plan === null) {
    io.out('The install records are fine; nothing to repair. Run `clonk doctor` for other checks.');
    return 0;
  }
  if (plan.restore.length > 0) return repairMissingFiles(options, plan, io);
  const lines = [
    plan.adopted.length === 0
      ? 'No installed components were found intact on disk.'
      : `Found ${String(plan.adopted.length)} component(s) still on disk:\n${plan.adopted.map((c) => `  ${c.id}`).join('\n')}`,
    ...(plan.configRebuilt
      ? [
          `.clonk/config.json will be recreated (scm ${plan.config.scm}, stack ${plan.config.stack ?? 'none'}).`,
        ]
      : []),
    'No project files are changed; files that match nothing stay untracked.',
  ];
  if (options.dryRun === true) {
    io.out(`${lines.join('\n')}\n\nDry run: nothing was changed.`);
    return 0;
  }
  const prompter = options.prompter;
  if (prompter === undefined) {
    io.err('clonk: `clonk repair` is interactive. Use --dry-run to preview without a terminal.');
    return 1;
  }
  prompter.intro('clonk repair');
  prompter.note(lines.join('\n'), 'Rebuilding .clonk/manifest.json');
  const ok = await prompter.confirm({ message: 'Rebuild the install records?', initial: true });
  if (ok === CANCEL || !ok) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }
  try {
    const result = await applyRepair(options.projectRoot, plan, options.clonkVersion);
    prompter.outro(
      `Tracking ${String(result.tracked)} file(s) again. Run \`clonk doctor\` to check.`,
    );
    return 0;
  } catch (error) {
    return failure(prompter, error);
  }
}

async function repairMissingFiles(
  options: Common & { prompter?: Prompter; dryRun?: boolean },
  plan: RepairPlan,
  io: CommandIO,
): Promise<number> {
  const lines = [
    `${String(plan.restore.length)} tracked file(s) are missing and will be restored:`,
    ...plan.restore.map((i) => `  ${i.path}`),
    'Files you changed are not touched. A backup is taken first.',
  ];
  if (options.dryRun === true) {
    io.out(`${lines.join('\n')}\n\nDry run: nothing was changed.`);
    return 0;
  }
  const prompter = options.prompter;
  if (prompter === undefined) {
    io.err('clonk: `clonk repair` is interactive. Use --dry-run to preview without a terminal.');
    return 1;
  }
  prompter.intro('clonk repair');
  prompter.note(lines.join('\n'), 'Restoring missing files');
  const ok = await prompter.confirm({ message: 'Restore these files?', initial: true });
  if (ok === CANCEL || !ok) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }
  try {
    const result = await applyRepair(options.projectRoot, plan, options.clonkVersion);
    prompter.outro(
      `Restored ${String(result.restored.length)} file(s). Undo with backup ${result.backupId}.`,
    );
    return 0;
  } catch (error) {
    return failure(prompter, error);
  }
}

/** `clonk delete`: remove what clonk installed, keeping your changes and the backups. */
export async function runDelete(
  options: Common & { catalog?: Catalog; prompter?: Prompter },
): Promise<number> {
  const io = options.io ?? defaultIO;
  const prompter = options.prompter;
  if (prompter === undefined) {
    io.err('clonk: `clonk delete` is interactive and needs a terminal.');
    return 1;
  }
  prompter.intro('clonk delete');
  const planned = await planDelete(options.projectRoot, options.catalog ?? (await loadCatalog()));
  if (planned.status === 'not-initialised') {
    prompter.error(NOT_INITIALISED.replace(/^clonk: /, ''));
    return 1;
  }
  if (planned.status === 'broken') {
    prompter.error(
      `The install records are damaged (${planned.reason}). Run \`clonk repair\` first.`,
    );
    return 1;
  }
  const { plan } = planned;
  const lines = [
    ...plan.remove.map((p) => `delete        ${p}`),
    ...plan.stripSection.map((p) => `remove section ${p}`),
    ...plan.keep.map((p) => `keep (edited) ${p}`),
    ...plan.json.map((p) => `keep (shared) ${p}  - remove the settings clonk added by hand`),
    'delete        .clonk/manifest.json, config.json and base copies (backups are kept)',
  ];
  prompter.note(lines.join('\n'), 'This will');
  const ok = await prompter.confirm({
    message: 'Remove clonk from this project? A backup is taken first.',
    initial: false,
  });
  if (ok === CANCEL || !ok) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }
  try {
    const result = await applyDelete(options.projectRoot, plan, options.clonkVersion);
    prompter.outro(`Done. Undo with \`clonk restore ${result.backupId}\`.`);
    return 0;
  } catch (error) {
    return failure(prompter, error);
  }
}
