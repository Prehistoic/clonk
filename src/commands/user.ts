import { homedir } from 'node:os';
import { join } from 'node:path';
import { type Catalog, type Component, loadCatalog } from '../core/catalog.js';
import { type ProjectConfig } from '../core/config.js';
import { InstallError, applyInstall, isInitialised, planInstall } from '../core/install.js';
import { type Env } from '../core/paths.js';
import { CANCEL, type Prompter } from '../ui/prompter.js';
import { renderReview, summariseChanges } from '../ui/review.js';
import { EXIT_CANCELLED } from './init.js';

/**
 * Where Claude Code keeps user-level settings: `$CLAUDE_CONFIG_DIR` if set, else `~/.claude`.
 * clonk's own records for it live in `.clonk/` inside that folder, like a project's.
 */
export function userRoot(env: Env = process.env, home: string = homedir()): string {
  const configured = env['CLAUDE_CONFIG_DIR'];
  return configured !== undefined && configured !== '' ? configured : join(home, '.claude');
}

/** The user-level state record reuses the project config shape; only the version fields matter. */
const USER_CONFIG: ProjectConfig = {
  schemaVersion: 1,
  preset: 'minimal',
  scm: 'none',
  stack: null,
  gitFlow: 'main',
};

export function userComponents(catalog: Catalog): Component[] {
  return catalog.byKind('user');
}

/**
 * What `clonk user init` ticks by default: everything except components that need a command
 * clonk does not install, so nothing is switched on that would fail on a machine without it.
 */
export function preselectedUserComponents(catalog: Catalog): Component[] {
  return userComponents(catalog).filter((c) => c.requiredCommands.length === 0);
}

/** `clonk user init`: install user-level settings, preferences and status line. */
export async function runUserInit(options: {
  root: string;
  prompter: Prompter;
  clonkVersion: string;
  catalog?: Catalog;
  width?: number;
}): Promise<number> {
  const { prompter, root } = options;
  const cancel = () => {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  };
  prompter.intro(`clonk ${options.clonkVersion}: user setup`);

  if (await isInitialised(root)) {
    prompter.error(`${root} is already set up by clonk. Run \`clonk user upgrade\` to update it.`);
    return 1;
  }
  prompter.note(
    `These settings apply to every project on this machine.\nFolder: ${root}`,
    'User-level setup',
  );

  const catalog = options.catalog ?? (await loadCatalog());
  const available = userComponents(catalog);
  const picked = await prompter.groupMultiselect({
    message: 'What should be installed?',
    groups: {
      'User-level setup': available.map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
    },
    initial: preselectedUserComponents(catalog).map((c) => c.id),
  });
  if (picked === CANCEL) return cancel();
  const chosen = picked.flatMap((id) => catalog.get(id) ?? []);

  const plan = await planInstall(root, chosen, { heading: null });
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
        { value: 'overwrite', label: 'Replace with clonk’s version', hint: 'yours is backed up' },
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
    const result = await applyInstall(root, plan, {
      clonkVersion: options.clonkVersion,
      config: USER_CONFIG,
      overwrite,
    });
    spinner.stop(`Done: ${String(result.written.length)} written`);
    prompter.outro(`Backup of what existed before: ${root}/.clonk/backups/${result.backupId}`);
    return 0;
  } catch (error) {
    spinner.fail('Nothing was changed');
    prompter.error(
      error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
    );
    return 1;
  }
}
