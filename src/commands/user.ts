import { homedir } from 'node:os';
import { join } from 'node:path';
import { type Catalog, type Component, loadCatalog } from '../core/catalog.js';
import { type ProjectConfig } from '../core/config.js';
import {
  InstallError,
  type PlannedChange,
  applyInstall,
  isInitialised,
  planInstall,
} from '../core/install.js';
import {
  DEFAULT_PERMISSION_LEVEL,
  LEGACY_PERMISSIONS,
  LEVEL_COMPONENTS,
  LEVEL_DESCRIPTIONS,
  PERMISSION_LEVELS,
  type PermissionLevel,
  applyLevelChange,
  currentLevel,
  hasLegacyPermissions,
  isLevelComponent,
  isPermissionLevel,
  planLevelChange,
} from '../core/permission-levels.js';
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

/** What the picker shows for the permissions; the level question then picks the real component. */
const PERMISSIONS_PICK = LEGACY_PERMISSIONS;

/** The user components offered one by one. The permission levels are offered as one choice. */
export function userComponents(catalog: Catalog): Component[] {
  return catalog.byKind('user').filter((c) => !isLevelComponent(c.id));
}

function levelChoices(): { value: PermissionLevel; label: string; hint: string }[] {
  return PERMISSION_LEVELS.map((value) => ({ value, ...LEVEL_DESCRIPTIONS[value] }));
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
  const levels = PERMISSION_LEVELS.flatMap((l) => catalog.get(LEVEL_COMPONENTS[l]) ?? []);
  const offer = [
    ...userComponents(catalog).map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
    ...(levels.length === 0
      ? []
      : [
          {
            value: PERMISSIONS_PICK,
            label: PERMISSIONS_PICK,
            hint: 'Permission rules for every project: relaxed or strict (you choose next)',
          },
        ]),
  ].sort((a, b) => (a.value < b.value ? -1 : 1));
  const picked = await prompter.groupMultiselect({
    message: 'What should be installed?',
    groups: {
      'User-level setup': offer,
    },
    initial: [...preselectedUserComponents(catalog).map((c) => c.id), PERMISSIONS_PICK].filter(
      (id) => offer.some((o) => o.value === id),
    ),
  });
  if (picked === CANCEL) return cancel();
  let ids = picked;
  if (ids.includes(PERMISSIONS_PICK)) {
    const level = await prompter.select<PermissionLevel>({
      message: 'How strict should the permissions be?',
      choices: levelChoices(),
      initial: DEFAULT_PERMISSION_LEVEL,
    });
    if (level === CANCEL) return cancel();
    ids = ids.map((id) => (id === PERMISSIONS_PICK ? LEVEL_COMPONENTS[level] : id));
  }
  const chosen = ids.flatMap((id) => catalog.get(id) ?? []);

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

/**
 * `clonk user permissions [level]`: show the permission level and switch it without reinstalling.
 * Your own entries in settings.json are kept; the old level's entries are swapped for the new one's.
 */
export async function runUserPermissions(options: {
  root: string;
  prompter: Prompter;
  clonkVersion: string;
  level?: string;
  catalog?: Catalog;
  width?: number;
}): Promise<number> {
  const { prompter, root } = options;
  prompter.intro(`clonk ${options.clonkVersion}: user permissions`);

  if (options.level !== undefined && !isPermissionLevel(options.level)) {
    prompter.error(
      `'${options.level}' is not a permission level. Choose one of: ${PERMISSION_LEVELS.join(', ')}.`,
    );
    return 1;
  }
  const current = await currentLevel(root);
  const legacy = current === null && (await hasLegacyPermissions(root));
  if (current === null && !legacy) {
    prompter.error(
      `${root} has no permissions installed by clonk. Run \`clonk user init\` and tick the permissions.`,
    );
    return 1;
  }
  prompter.info(
    current === null
      ? 'Your permissions come from an older clonk, before there were levels. Pick one to replace them; your own entries are kept.'
      : `Current permission level: ${current}`,
  );

  let target: PermissionLevel;
  if (options.level !== undefined && isPermissionLevel(options.level)) {
    target = options.level;
  } else {
    const answer = await prompter.select<PermissionLevel>({
      message: 'Switch to which level?',
      choices: levelChoices(),
      initial: current ?? DEFAULT_PERMISSION_LEVEL,
    });
    if (answer === CANCEL) {
      prompter.cancelled('Nothing was changed.');
      return EXIT_CANCELLED;
    }
    target = answer;
  }

  const catalog = options.catalog ?? (await loadCatalog());
  const plan = await planLevelChange(root, catalog, target);
  if (plan.status === 'unchanged') {
    prompter.outro(`Already on the ${plan.level} level. Nothing to do.`);
    return 0;
  }
  if (plan.status !== 'ok') {
    prompter.error(
      plan.status === 'broken' ? plan.reason : `${root} has no permissions installed by clonk.`,
    );
    return 1;
  }
  const { change } = plan;
  const planned: PlannedChange = {
    path: 'settings.json',
    strategy: 'json',
    components: change.components,
    action: 'update',
    artifact: change.artifact,
    newContent: change.newContent,
    oldContent: change.oldContent,
    mode: undefined,
    keptDifferences: change.keptDifferences,
  };
  prompter.note(
    renderReview([planned], {
      ...(options.width === undefined ? {} : { width: options.width }),
      color: true,
    }),
    `Switch from ${change.from ?? 'the old permissions'} to ${change.to}`,
  );
  if (change.keptDifferences.length > 0) {
    prompter.warn(
      `Your values are kept where you changed them: ${change.keptDifferences.join(', ')}`,
    );
  }
  const proceed = await prompter.confirm({ message: 'Write these changes?', initial: true });
  if (proceed === CANCEL || !proceed) {
    prompter.cancelled('Nothing was changed.');
    return EXIT_CANCELLED;
  }

  const spinner = prompter.spinner();
  spinner.start('Writing settings.json');
  try {
    const result = await applyLevelChange(root, change, options.clonkVersion);
    spinner.stop(`Permissions are now ${change.to}`);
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
