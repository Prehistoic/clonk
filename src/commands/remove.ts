import { type Catalog, loadCatalog } from '../core/catalog.js';
import {
  ComponentError,
  type RemoveItem,
  applyRemove,
  loadInstalled,
  planRemove,
} from '../core/components.js';
import { InstallError } from '../core/install.js';
import { applyDelete, planDelete } from '../core/maintenance.js';
import { CANCEL, type Prompter } from '../ui/prompter.js';
import { unavailableMessage } from './add.js';
import { EXIT_CANCELLED } from './init.js';

export interface RemoveOptions {
  projectRoot: string;
  prompter: Prompter;
  clonkVersion: string;
  /** Component ids from the command line; none and no `all` means ask. */
  ids?: readonly string[];
  /** Remove everything clonk installed (what `clonk delete` used to do). */
  all?: boolean;
  /** Remove even when other installed components need the one being removed. */
  force?: boolean;
  catalog?: Catalog;
}

const ALL = 'all';

function describe(item: RemoveItem): string {
  switch (item.action) {
    case 'delete':
      return `delete          ${item.path}`;
    case 'keep':
      return `keep (edited)   ${item.path}  - you changed it, so it stays and is no longer tracked`;
    case 'forget':
      return `forget          ${item.path}  - already gone from disk`;
    case 'edit':
      return item.newContent === null
        ? `delete          ${item.path}  - nothing else is left in it`
        : `edit            ${item.path}  - only clonk's entries are taken out`;
  }
}

/**
 * `clonk remove [component...] [--all]`: take single components out of the project, or everything
 * with `--all`. Files you changed are kept and a backup is taken first. Returns the exit code.
 */
export async function runRemove(options: RemoveOptions): Promise<number> {
  const { projectRoot, prompter, clonkVersion } = options;
  const cancel = (): number => {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  };
  prompter.intro('clonk remove');
  const catalog = options.catalog ?? (await loadCatalog());
  const given = [...(options.ids ?? [])];

  if (options.all === true && given.length > 0) {
    prompter.error('Use either component names or --all, not both.');
    return 1;
  }
  let everything = options.all === true;
  let ids = given;

  if (!everything && ids.length === 0) {
    const project = await loadInstalled(projectRoot);
    if (project.status !== 'ok') {
      prompter.error(
        unavailableMessage(
          project.status,
          project.status === 'broken' ? project.reason : undefined,
        ),
      );
      return 1;
    }
    const installed = [...project.installed].sort().flatMap((id) => catalog.get(id) ?? []);
    const answer = await prompter.select<string>({
      message: 'Which component do you want to remove?',
      choices: [
        { value: ALL, label: ALL, hint: 'remove everything clonk installed' },
        ...installed.map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
      ],
    });
    if (answer === CANCEL) return cancel();
    if (answer === ALL) everything = true;
    else ids = [answer];
  }

  return everything
    ? removeEverything(options, catalog, cancel)
    : removeComponents(options, catalog, ids, cancel);
}

async function removeEverything(
  options: RemoveOptions,
  catalog: Catalog,
  cancel: () => number,
): Promise<number> {
  const { projectRoot, prompter, clonkVersion } = options;
  const planned = await planDelete(projectRoot, catalog);
  if (planned.status !== 'ok') {
    prompter.error(
      unavailableMessage(planned.status, planned.status === 'broken' ? planned.reason : undefined),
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
  if (ok === CANCEL || !ok) return cancel();
  try {
    const result = await applyDelete(projectRoot, plan, options.clonkVersion);
    prompter.outro(`Done. Undo with \`clonk restore ${result.backupId}\`.`);
    return 0;
  } catch (error) {
    return fail(prompter, error);
  }
}

async function removeComponents(
  options: RemoveOptions,
  catalog: Catalog,
  ids: readonly string[],
  cancel: () => number,
): Promise<number> {
  const { projectRoot, prompter, clonkVersion } = options;
  let planned: Awaited<ReturnType<typeof planRemove>>;
  try {
    planned = await planRemove(projectRoot, catalog, ids, {
      force: options.force === true,
    });
  } catch (error) {
    if (error instanceof ComponentError || error instanceof InstallError) {
      prompter.error(error.message);
      return 1;
    }
    throw error;
  }
  if (planned.status !== 'ok') {
    prompter.error(
      unavailableMessage(planned.status, planned.status === 'broken' ? planned.reason : undefined),
    );
    return 1;
  }
  const { plan } = planned;
  for (const dependent of plan.dependents) {
    prompter.warn(`${dependent.id} needs ${dependent.needs.join(', ')} and may stop working.`);
  }
  prompter.note(
    plan.items.map(describe).join('\n'),
    `Removing ${plan.components.map((c) => c.id).join(', ')}`,
  );
  if (plan.config !== null) {
    prompter.info('The project has no stack afterwards (.clonk/config.json is updated).');
  }
  const ok = await prompter.confirm({
    message: 'Remove these? A backup is taken first.',
    initial: false,
  });
  if (ok === CANCEL || !ok) return cancel();
  try {
    const result = await applyRemove(projectRoot, plan, clonkVersion);
    prompter.outro(`Removed. Undo with \`clonk restore ${result.backupId}\`.`);
    return 0;
  } catch (error) {
    return fail(prompter, error);
  }
}

function fail(prompter: Prompter, error: unknown): number {
  prompter.error(
    error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
  );
  return 1;
}
