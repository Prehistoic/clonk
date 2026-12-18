import { type Catalog, type Component, loadCatalog } from '../core/catalog.js';
import { ComponentError, addableComponents, loadInstalled, planAdd } from '../core/components.js';
import { InstallError, applyInstall } from '../core/install.js';
import { CANCEL, type Prompter } from '../ui/prompter.js';
import { renderReview, summariseChanges } from '../ui/review.js';
import { EXIT_CANCELLED } from './init.js';
import { NOT_INITIALISED } from './io.js';

export interface AddOptions {
  projectRoot: string;
  prompter: Prompter;
  clonkVersion: string;
  /** Component ids from the command line; none means ask. */
  ids?: readonly string[];
  catalog?: Catalog;
  width?: number;
}

export function unavailableMessage(status: 'not-initialised' | 'broken', reason?: string): string {
  return status === 'not-initialised'
    ? NOT_INITIALISED.replace(/^clonk: /, '')
    : `The install records are damaged (${reason ?? 'unknown'}). Run \`clonk repair\` first.`;
}

/** The groups of the no-argument question, in kind order. */
function groupByKind(components: readonly Component[]): Record<string, Component[]> {
  const groups: Record<string, Component[]> = {};
  for (const component of components) {
    (groups[component.kind] ??= []).push(component);
  }
  return groups;
}

/**
 * `clonk add [component...]`: install single components into an initialised project, after the
 * same review `init` shows. Returns the process exit code.
 */
export async function runAdd(options: AddOptions): Promise<number> {
  const { projectRoot, prompter, clonkVersion } = options;
  const cancel = (): number => {
    prompter.cancelled('Cancelled. Nothing was written.');
    return EXIT_CANCELLED;
  };
  prompter.intro('clonk add');
  const catalog = options.catalog ?? (await loadCatalog());

  const project = await loadInstalled(projectRoot);
  if (project.status !== 'ok') {
    prompter.error(
      unavailableMessage(project.status, project.status === 'broken' ? project.reason : undefined),
    );
    return 1;
  }

  let ids = [...(options.ids ?? [])];
  if (ids.length === 0) {
    const choices = addableComponents(catalog, project.installed, project.config);
    if (choices.length === 0) {
      prompter.info('Everything that can be added is installed already.');
      return 0;
    }
    const groups = groupByKind(choices);
    const answer = await prompter.groupMultiselect({
      message: 'Which components do you want to add? (a = all in a group)',
      groups: Object.fromEntries(
        Object.entries(groups).map(([kind, members]) => [
          kind,
          members.map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
        ]),
      ),
      initial: [],
    });
    if (answer === CANCEL) return cancel();
    if (answer.length === 0) {
      prompter.cancelled('Nothing selected. Nothing was written.');
      return 0;
    }
    ids = answer;
  }

  let planned: Awaited<ReturnType<typeof planAdd>>;
  try {
    planned = await planAdd(projectRoot, catalog, ids);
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
  if (planned.alreadyInstalled.length > 0) {
    prompter.info(`Already installed: ${planned.alreadyInstalled.map((c) => c.id).join(', ')}`);
  }
  if (planned.requested.length === 0) {
    prompter.outro('Nothing to add.');
    return 0;
  }

  if (planned.dependencies.length > 0) {
    const needed = planned.dependencies.map((c) => c.id).join(', ');
    const ok = await prompter.confirm({
      message: `${planned.requested.map((c) => c.id).join(', ')} needs ${needed}. Add that too?`,
      initial: true,
    });
    if (ok === CANCEL || !ok) return cancel();
  }

  const { plan } = planned;
  const overwrite = new Set<string>();
  for (const change of plan.changes) {
    if (change.action !== 'conflict') continue;
    if (change.strategy !== 'file') {
      prompter.warn(
        `${change.path}: ${change.reason ?? 'cannot be merged'}. It will be left as it is.`,
      );
      continue;
    }
    const answer = await prompter.select<'keep' | 'overwrite'>({
      message: `${change.path} already exists with different content.`,
      choices: [
        { value: 'keep', label: 'Keep mine', hint: 'clonk will not touch it' },
        {
          value: 'overwrite',
          label: 'Replace with clonk’s version',
          hint: 'yours is backed up first',
        },
      ],
      initial: 'keep',
    });
    if (answer === CANCEL) return cancel();
    if (answer === 'overwrite') overwrite.add(change.path);
  }

  prompter.note(
    renderReview(plan.changes, {
      overwrite,
      ...(options.width === undefined ? {} : { width: options.width }),
      color: true,
    }),
    summariseChanges(plan.changes, overwrite),
  );
  const proceed = await prompter.confirm({ message: 'Write these changes?', initial: true });
  if (proceed === CANCEL || !proceed) return cancel();

  const spinner = prompter.spinner();
  spinner.start('Writing files');
  try {
    const result = await applyInstall(projectRoot, plan, {
      clonkVersion,
      config: planned.config,
      manifest: planned.manifest,
      overwrite,
      label: 'add',
    });
    spinner.stop(
      `Done: ${result.written.length} written, ${result.adopted.length} already up to date`,
    );
    if (result.skipped.length > 0) prompter.warn(`Left untouched: ${result.skipped.join(', ')}`);
    if (planned.requested.some((c) => c.kind === 'stack')) {
      prompter.info('Run `clonk doctor` to check the stack tools and see how to install them.');
    }
    prompter.outro(`Added. Undo with \`clonk restore ${result.backupId}\`.`);
    return 0;
  } catch (error) {
    spinner.fail('Nothing was changed');
    prompter.error(
      error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
    );
    return 1;
  }
}
