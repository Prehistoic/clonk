import { basename } from 'node:path';
import {
  type Catalog,
  type Component,
  KINDS,
  type Kind,
  loadCatalog,
  PRESETS,
  type Preset,
} from '../core/catalog.js';
import { type ProjectConfig, SCM_HOSTS, type ScmHost } from '../core/config.js';
import { type Detection, detectProject } from '../core/detect.js';
import { renderComponentText } from '../core/docs.js';
import { applyInstall, InstallError, isInitialised, planInstall } from '../core/install.js';
import { CANCEL, type Choice, type Prompter } from '../ui/prompter.js';
import { renderReview, summariseChanges } from '../ui/review.js';

export const EXIT_CANCELLED = 130;

export interface InitOptions {
  projectRoot: string;
  prompter: Prompter;
  clonkVersion: string;
  catalog?: Catalog;
  width?: number;
}

const KIND_TITLES: Record<Kind, string> = {
  core: 'Core setup',
  agent: 'Agents',
  command: 'Slash commands',
  skill: 'Skills',
  hook: 'Hooks',
  stack: 'Language toolchains',
  rule: 'Rules',
  mcp: 'MCP servers',
  ci: 'CI workflows',
  'repo-file': 'Repository files',
  'scm-file': 'Collaboration files',
  user: 'User-level setup',
};

const PRESET_BLURBS: Record<Preset, string> = {
  minimal: 'CLAUDE.md, permissions and gitignore only',
  default: 'the essentials plus everyday commands and rules',
  full: 'everything clonk offers',
};

export function componentsForPreset(catalog: Catalog, preset: Preset): Component[] {
  return catalog.components.filter((c) => c.presets.includes(preset));
}

function describeProject(detection: Detection): string {
  const stack = detection.stacks.length === 0 ? 'none detected' : detection.stacks.join(', ');
  const git = !detection.isGitRepo
    ? 'not a git repository'
    : [
        detection.branch === null ? 'detached HEAD' : `branch ${detection.branch}`,
        detection.scm === null ? 'no recognised remote' : `host ${detection.scm}`,
      ].join(', ');
  const existing = [
    detection.hasClaudeMd ? 'CLAUDE.md' : null,
    detection.hasClaudeDir ? '.claude/' : null,
  ].filter((x): x is string => x !== null);
  return [
    `Stack:     ${stack}`,
    `Git:       ${git}`,
    `Existing:  ${existing.length === 0 ? 'no Claude Code files yet' : `${existing.join(' and ')} (kept, never overwritten silently)`}`,
  ].join('\n');
}

/** Lets the user read about components before choosing, without leaving the flow. */
async function browseDocs(prompter: Prompter, catalog: Catalog): Promise<boolean> {
  const wants = await prompter.confirm({
    message: 'Read about any component before choosing?',
    initial: false,
  });
  if (wants === CANCEL) return false;
  if (!wants) return true;

  for (;;) {
    const choices: Choice<string>[] = [
      { value: '', label: 'Done reading, continue' },
      ...catalog.components.map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
    ];
    const picked = await prompter.select({ message: 'Which component?', choices, initial: '' });
    if (picked === CANCEL) return false;
    if (picked === '') return true;
    const component = catalog.get(picked);
    if (component !== undefined) prompter.note(renderComponentText(component), component.id);
  }
}

/**
 * `clonk init`: detect the project, let the user choose what to install, show exactly what will
 * happen, and only then write. Returns the process exit code.
 */
export async function runInit(options: InitOptions): Promise<number> {
  const { projectRoot, prompter, clonkVersion } = options;
  const cancel = (): number => {
    prompter.cancelled('Cancelled. Nothing was written.');
    return EXIT_CANCELLED;
  };

  prompter.intro(`clonk ${clonkVersion}`);

  if (await isInitialised(projectRoot)) {
    prompter.error(
      'This project already has clonk state in .clonk/, so `clonk init` will not run again.\n' +
        'Run `clonk status` to see where it stands, or `clonk upgrade` to bring it up to date.',
    );
    return 1;
  }

  const catalog = options.catalog ?? (await loadCatalog());
  const detection = await detectProject(projectRoot);
  prompter.note(describeProject(detection), basename(projectRoot));
  if (!detection.isGitRepo) {
    prompter.warn(
      'This is not a git repository. clonk still works, but git-based features will not.',
    );
  }

  const preset = await prompter.select<Preset>({
    message: 'Which preset?',
    choices: PRESETS.map((p) => ({
      value: p,
      label: p,
      hint: `${componentsForPreset(catalog, p).length} components: ${PRESET_BLURBS[p]}`,
    })),
    initial: 'default',
  });
  if (preset === CANCEL) return cancel();

  if (!(await browseDocs(prompter, catalog))) return cancel();

  const groups: Record<string, Choice<string>[]> = {};
  for (const kind of KINDS.filter((k) => k !== 'stack' && k !== 'user' && k !== 'scm-file')) {
    const members = catalog.byKind(kind);
    if (members.length > 0) {
      groups[KIND_TITLES[kind]] = members.map((c) => ({
        value: c.id,
        label: c.id,
        hint: c.summary,
      }));
    }
  }
  const chosenIds = await prompter.groupMultiselect({
    message: 'What should be installed?',
    groups,
    initial: componentsForPreset(catalog, preset).map((c) => c.id),
  });
  if (chosenIds === CANCEL) return cancel();
  const chosen = chosenIds.flatMap((id) => catalog.get(id) ?? []);

  let scm: ScmHost;
  if (detection.scm !== null) {
    scm = detection.scm;
  } else {
    const answer = await prompter.select<ScmHost>({
      message: 'Where is this project hosted?',
      choices: SCM_HOSTS.map((h) => ({ value: h, label: h === 'none' ? 'neither / not sure' : h })),
      initial: 'none',
    });
    if (answer === CANCEL) return cancel();
    scm = answer;
  }

  let stack: string | null = detection.stacks[0] ?? null;
  if (detection.stacks.length > 1) {
    const answer = await prompter.select({
      message: 'Several stacks were detected. Which is the main one?',
      choices: detection.stacks.map((s) => ({ value: s, label: s })),
      initial: detection.stacks[0],
    });
    if (answer === CANCEL) return cancel();
    stack = answer;
  }

  const hostFiles =
    scm === 'none' ? [] : catalog.byKind('scm-file').filter((c) => c.name.startsWith(`${scm}-`));
  if (hostFiles.length > 0) {
    const kept = await prompter.groupMultiselect({
      message: `Add collaboration files for ${scm === 'github' ? 'GitHub' : 'GitLab'}? Untick what you do not want.`,
      groups: {
        'Collaboration files': hostFiles.map((c) => ({
          value: c.id,
          label: c.id,
          hint: c.summary,
        })),
      },
      initial: hostFiles.map((c) => c.id),
    });
    if (kept === CANCEL) return cancel();
    for (const id of kept) {
      const component = catalog.get(id);
      if (component !== undefined && !chosen.includes(component)) chosen.push(component);
    }
  }

  const toolchain = stack === null ? undefined : catalog.get(`stack/${stack}`);
  if (stack !== null && toolchain !== undefined) {
    const answer = await prompter.confirm({
      message: `Set up the ${stack} toolchain? (${toolchain.summary})`,
      initial: preset !== 'minimal',
    });
    if (answer === CANCEL) return cancel();
    if (answer) {
      for (const id of [toolchain.id, 'hook/run-tool']) {
        const component = catalog.get(id);
        if (component !== undefined && !chosen.includes(component)) chosen.push(component);
      }
    } else {
      stack = null;
    }
  }

  const plan = await planInstall(projectRoot, chosen);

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

  const config: ProjectConfig = {
    schemaVersion: 1,
    preset,
    scm,
    stack,
    profile: 'standard',
  };
  const spinner = prompter.spinner();
  spinner.start('Writing files');
  try {
    const result = await applyInstall(projectRoot, plan, { clonkVersion, config, overwrite });
    spinner.stop(
      `Done: ${result.written.length} written, ${result.adopted.length} already up to date`,
    );
    if (result.skipped.length > 0) {
      prompter.warn(`Left untouched: ${result.skipped.join(', ')}`);
    }
    prompter.note(
      [
        'Start Claude Code in this directory:  claude',
        'Everything clonk installed is described by:  clonk info',
        `A backup of what existed before is in .clonk/backups/${result.backupId}`,
      ].join('\n'),
      'Next steps',
    );
    prompter.outro('clonk is set up.');
    return 0;
  } catch (error) {
    spinner.fail('Nothing was changed');
    prompter.error(
      error instanceof InstallError ? error.message : `Unexpected error: ${String(error)}`,
    );
    return 1;
  }
}
