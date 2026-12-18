import { basename } from 'node:path';
import {
  type Catalog,
  type Component,
  type Kind,
  loadCatalog,
  PRESETS,
  type Preset,
} from '../core/catalog.js';
import {
  FLOW_RENOVATE,
  FLOW_RULES,
  PACKAGE_MANAGERS,
  type GitFlow,
  type ProjectConfig,
  type ScmHost,
} from '../core/config.js';
import { type Detection, detectProject } from '../core/detect.js';
import { applyInstall, InstallError, isInitialised, planInstall } from '../core/install.js';
import { CANCEL, type Choice, type Prompter } from '../ui/prompter.js';
import {
  applyToolInstall,
  externalManifests,
  planToolInstall,
  planToolSetup,
  type ToolSetup,
} from '../core/tool-setup.js';
import type { DownloadDeps } from '../core/download.js';
import { managerFor } from '../core/tool-plan.js';
import { loadToolchain, type Exec, isKnownStack } from '../core/toolchain.js';
import { renderReview, summariseChanges } from '../ui/review.js';

export const EXIT_CANCELLED = 130;

export interface InitOptions {
  projectRoot: string;
  prompter: Prompter;
  clonkVersion: string;
  catalog?: Catalog;
  width?: number;
  /** Runs the toolchain checks and installs; tests replace it. */
  exec?: Exec;
  /** Replaces the network and the install directory for downloaded tools; tests use it. */
  download?: DownloadDeps;
}

const PRESET_BLURBS: Record<Preset, string> = {
  minimal: 'CLAUDE.md, permissions, gitignore and the /review command only',
  default: 'the essentials plus everyday commands and rules',
  custom: 'start from the default set and pick any component',
};

/** The questions `custom` asks, in order; a group without members is skipped. */
const CUSTOM_GROUPS: { title: string; kinds: Kind[] }[] = [
  { title: 'Extensions: agents, commands and skills', kinds: ['agent', 'command', 'skill'] },
  { title: 'Automation: hooks, rules and MCP servers', kinds: ['hook', 'rule', 'mcp'] },
  { title: 'Project files: CI workflows and repository files', kinds: ['ci', 'repo-file'] },
];

const SKIP_STACK = 'skip';

/** Skip is last and is stored as `none`, so the config format is unchanged. */
const HOST_CHOICES: Choice<ScmHost>[] = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
  { value: 'none', label: 'Skip', hint: 'no collaboration files' },
];

const FLOW_CHOICES: Choice<GitFlow>[] = [
  { value: 'main', label: 'feature → main', hint: 'feature branches merge straight into main' },
  {
    value: 'release',
    label: 'feature → release → main',
    hint: 'features merge into a release/<version> branch, which merges into main',
  },
];

/** How each package manager is offered, by stack; the first is the default (see PACKAGE_MANAGERS). */
const MANAGER_CHOICES: Record<string, Record<string, Choice<string>>> = {
  python: {
    uv: { value: 'uv', label: 'uv + pyproject.toml', hint: 'uv add --dev <tool>' },
    pip: {
      value: 'pip',
      label: 'pip + requirements-dev.txt',
      hint: 'clonk writes requirements-dev.txt and installs it into .venv',
    },
    poetry: {
      value: 'poetry',
      label: 'poetry + pyproject.toml',
      hint: 'poetry add --group dev <tool>',
    },
  },
};

const BRANCH_POLICY = 'ci/github-branch-policy';

/** Components init installs or offers on its own, so the grouped questions leave them out. */
const FLOW_COMPONENTS = new Set<string>([
  ...Object.values(FLOW_RULES),
  ...Object.values(FLOW_RENOVATE),
  BRANCH_POLICY,
]);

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
        'Run `clonk doctor` to see where it stands, or `clonk upgrade` to bring it up to date.',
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
      hint:
        p === 'custom'
          ? PRESET_BLURBS[p]
          : `${componentsForPreset(catalog, p).length} components: ${PRESET_BLURBS[p]}`,
    })),
    initial: 'default',
  });
  if (preset === CANCEL) return cancel();

  const gitFlow = await prompter.select<GitFlow>({
    message: 'Which git flow does this project follow?',
    choices: FLOW_CHOICES,
    initial: 'main',
  });
  if (gitFlow === CANCEL) return cancel();

  const chosen = componentsForPreset(catalog, preset === 'custom' ? 'default' : preset);
  if (preset === 'custom') {
    // Custom starts from the default set; each group question replaces that group's members.
    const grouped = new Set<Kind>(CUSTOM_GROUPS.flatMap((g) => g.kinds));
    const selected = chosen.filter((c) => !grouped.has(c.kind));
    for (const group of CUSTOM_GROUPS) {
      const members = group.kinds
        .flatMap((kind) => catalog.byKind(kind))
        .filter((c) => !FLOW_COMPONENTS.has(c.id) || c.id === FLOW_RENOVATE[gitFlow]);
      if (members.length === 0) continue;
      const answer = await prompter.multiselect({
        message: `${group.title} (a = all)`,
        choices: members.map((c) => ({ value: c.id, label: c.id, hint: c.summary })),
        initial: chosen.filter((c) => members.includes(c)).map((c) => c.id),
      });
      if (answer === CANCEL) return cancel();
      selected.push(...answer.flatMap((id) => catalog.get(id) ?? []));
    }
    chosen.splice(0, chosen.length, ...selected);
  }

  let scm: ScmHost;
  if (detection.scm !== null) {
    scm = detection.scm;
  } else {
    const answer = await prompter.select<ScmHost>({
      message: 'Where is this project hosted?',
      choices: HOST_CHOICES,
      initial: 'github',
    });
    if (answer === CANCEL) return cancel();
    scm = answer;
  }

  // minimal is a fixed set without a toolchain, so it neither asks nor records a stack.
  let stack: string | null = null;
  // Asked only when the stack was chosen by hand; a detected stack gets a detected manager.
  let chosenManager: string | null = null;
  if (preset !== 'minimal') {
    if (detection.stacks.length > 0) {
      stack = detection.stacks[0] ?? null;
    } else {
      const answer = await prompter.select<string>({
        message: 'Which language stack does this project use?',
        choices: [
          ...catalog.byKind('stack').map((c) => ({
            value: c.name,
            label: c.name,
            hint: c.summary,
          })),
          { value: SKIP_STACK, label: 'Skip', hint: 'no toolchain' },
        ],
        initial: SKIP_STACK,
      });
      if (answer === CANCEL) return cancel();
      stack = answer === SKIP_STACK ? null : answer;
      const offered = stack === null ? undefined : MANAGER_CHOICES[stack];
      if (stack !== null && offered !== undefined) {
        const manager = await prompter.select<string>({
          message: `How is this ${stack} project built?`,
          choices: (PACKAGE_MANAGERS[stack] ?? []).flatMap((name) => offered[name] ?? []),
          initial: PACKAGE_MANAGERS[stack]?.[0] ?? '',
        });
        if (manager === CANCEL) return cancel();
        chosenManager = manager;
      }
    }
  }

  // minimal is core files only, so it records the flow but installs no rule for it.
  if (preset !== 'minimal') {
    const rule = catalog.get(FLOW_RULES[gitFlow]);
    if (rule !== undefined && !chosen.includes(rule)) chosen.push(rule);
  }

  const policy = catalog.get(BRANCH_POLICY);
  if (preset === 'custom' && gitFlow === 'release' && scm === 'github' && policy !== undefined) {
    const add = await prompter.confirm({
      message: `Add ${policy.id}? ${policy.summary}`,
      initial: false,
    });
    if (add === CANCEL) return cancel();
    if (add && !chosen.includes(policy)) chosen.push(policy);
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
  if (toolchain === undefined) {
    stack = null;
  } else {
    for (const id of [toolchain.id, 'hook/run-tool']) {
      const component = catalog.get(id);
      if (component !== undefined && !chosen.includes(component)) chosen.push(component);
    }
  }

  const toolchainFor = stack !== null && isKnownStack(stack) ? await loadToolchain(stack) : null;
  // The manager that will actually be used, which is what the config records.
  const packageManager =
    stack !== null && PACKAGE_MANAGERS[stack] !== undefined
      ? await managerFor(stack, projectRoot, chosenManager)
      : undefined;
  const setup = await planToolSetup(toolchainFor, projectRoot, packageManager);
  const plan = await planInstall(projectRoot, chosen, { declarations: setup.declarations });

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

  const external = externalManifests(
    setup,
    projectRoot,
    new Set(plan.changes.map((change) => change.path)),
  );
  prompter.note(
    renderReview(plan.changes, {
      external,
      overwrite,
      ...(options.width === undefined ? {} : { width: options.width }),
      color: true,
    }),
    summariseChanges(plan.changes, overwrite, external),
  );
  const proceed = await prompter.confirm({ message: 'Write these changes?', initial: true });
  if (proceed === CANCEL || !proceed) return cancel();

  const config: ProjectConfig = {
    schemaVersion: 1,
    preset,
    scm,
    stack,
    gitFlow,
    ...(packageManager === undefined ? {} : { packageManager }),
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
    if (toolchainFor !== null) {
      await offerToolInstall(prompter, projectRoot, setup, options.exec, options.download);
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

/**
 * After the files are written: offers to install the missing tools that have an install command.
 * A failure here never undoes the setup.
 */
async function offerToolInstall(
  prompter: Prompter,
  root: string,
  setup: ToolSetup,
  exec: Exec | undefined,
  download: DownloadDeps | undefined,
): Promise<void> {
  const plan = await planToolInstall(setup, root, exec);
  if (plan.nothingToDo) return;
  let leftOver = false;
  if (plan.preview.length > 0) {
    const install = await prompter.confirm({
      message: `Install the missing tools now? This runs:\n${plan.preview.join('\n')}`,
      initial: true,
    });
    leftOver = install !== true;
    if (install === true) {
      const results = await applyToolInstall(
        plan,
        root,
        {
          ...(exec === undefined ? {} : { exec }),
          ...(download === undefined ? {} : { download }),
        },
        ({ level, text }) => prompter[level](text),
      );
      leftOver = results.some((result) => !result.ok);
    }
  }
  if (plan.manual.length > 0 || leftOver) {
    prompter.info(
      'Run `clonk doctor` to see which tools are still missing and how to install them.',
    );
  }
}
