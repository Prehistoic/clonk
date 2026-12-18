import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Catalog, type Component, loadCatalog } from '../core/catalog.js';
import {
  type FileHealth,
  type FileState,
  type ProjectState,
  inspectProject,
  jsonContains,
} from '../core/state.js';
import { FLOW_RULES, type GitFlow, loadProjectConfig } from '../core/config.js';
import { detectProject, isGitRepository } from '../core/detect.js';
import type { Json } from '../core/merge.js';
import { LEGACY_PERMISSIONS, levelOf } from '../core/permission-levels.js';
import {
  type Exec,
  type ToolStatus,
  checkTool,
  commandExists,
  defaultExec,
  isKnownStack,
  loadToolchain,
} from '../core/toolchain.js';
import { type ToolPlan, resolveTools } from '../core/tool-plan.js';
import { type Formatter, defaultFormatter } from '../ui/format.js';
import { type CommandIO, defaultIO } from './io.js';

type CheckLevel = 'ok' | 'warn' | 'fail';
interface Check {
  id: string;
  level: CheckLevel;
  /** One line: what is the case. */
  title: string;
  /** What was looked at. */
  detail: string;
  /** What to do about it, or null when nothing is needed. */
  fix: string | null;
}

type Scope = 'project' | 'user';
const CLAUDE_MD_MAX_LINES = 200;
const FLOW_NAMES: Record<GitFlow, string> = {
  main: 'feature to main',
  release: 'feature to release to main',
};
const SENSITIVE_IGNORES = ['.env', '*.pem', '*.key'];

/** Reduces a .gitignore line to a comparable pattern, or null for blanks, comments and negations. */
function normalizeIgnore(line: string): string | null {
  let pattern = line.trim();
  if (pattern === '' || pattern.startsWith('#') || pattern.startsWith('!')) return null;
  pattern = pattern.replace(/^\/+/, '').replace(/\/+$/, '');
  while (pattern.startsWith('**/')) pattern = pattern.slice(3);
  return pattern === '' ? null : pattern;
}

function stateChecks(root: string, state: ProjectState, scope: Scope, inGit: boolean): Check[] {
  const checks: Check[] = [];
  const add = (
    id: string,
    level: CheckLevel,
    title: string,
    detail: string,
    fix: string | null = null,
  ) => checks.push({ id, level, title, detail, fix });

  add('manifest', 'ok', `${String(state.files.length)} files tracked`, 'read .clonk/manifest.json');
  if (state.configProblem === null) {
    add('config', 'ok', '.clonk/config.json is valid', 'read .clonk/config.json');
  } else {
    add(
      'config',
      'fail',
      state.configProblem,
      'read .clonk/config.json',
      'Fix or restore .clonk/config.json (a backup is in .clonk/backups).',
    );
  }

  for (const file of state.files) {
    for (const problem of file.problems) {
      add(file.path, 'fail', `${file.path} ${problem}`, `inspected ${file.path}`);
    }
    if (file.health === 'missing') {
      add(
        file.path,
        'fail',
        `${file.path} is missing (or clonk's part of it was removed)`,
        `compared ${file.path} with the install records`,
        'Run `clonk repair` to restore it.',
      );
    } else if (file.health === 'conflicted') {
      add(
        file.path,
        'warn',
        `${file.path} was changed by you and by the templates`,
        `compared ${file.path} with the install records and the current templates`,
        'Run `clonk upgrade` to merge the template changes with yours.',
      );
    } else if (file.health === 'outdated') {
      add(
        file.path,
        'warn',
        `${file.path} has a newer template available`,
        `compared ${file.path} with the current templates`,
        'Run `clonk upgrade` to bring it up to date.',
      );
    }
    // 'modified' is the user's right, so it is not reported as a problem.
  }
  if (state.unknownComponents.length > 0) {
    add(
      'components',
      'warn',
      `installed components this clonk no longer ships: ${state.unknownComponents.join(', ')}`,
      'compared the install records with the components this clonk ships',
      'Update clonk, or run `clonk remove --all` to remove what it installed.',
    );
  }

  if (scope === 'user') {
    const ids = state.files.flatMap((f) => f.entry.components);
    const level = levelOf(ids);
    if (level === null && ids.includes(LEGACY_PERMISSIONS)) {
      add(
        'permission-level',
        'warn',
        'permissions come from an older clonk and have no level',
        'read the installed components in .clonk/manifest.json',
        'Run `clonk user permissions relaxed` or `clonk user permissions strict`.',
      );
    }
    if (level !== null) {
      add(
        'permission-level',
        'ok',
        `permission level: ${level}`,
        'read the installed components in .clonk/manifest.json',
      );
    }
  }

  if (scope === 'project' && state.config !== null) {
    const { gitFlow } = state.config;
    const other: GitFlow = gitFlow === 'main' ? 'release' : 'main';
    const installed = new Set(state.files.flatMap((f) => f.entry.components));
    if (installed.has(FLOW_RULES[other])) {
      add(
        'git-flow',
        'warn',
        `the git flow is ${FLOW_NAMES[gitFlow]}, but ${FLOW_RULES[other]} (${FLOW_NAMES[other]}) is installed`,
        'compared .clonk/config.json with the installed rules',
        `Remove ${FLOW_RULES[other]} with \`clonk remove ${FLOW_RULES[other]}\`, or re-run \`clonk init\` to choose the flow again.`,
      );
    }
  }

  if (scope === 'project') {
    add(
      'git',
      inGit ? 'ok' : 'warn',
      inGit ? 'inside a git repository' : 'not a git repository',
      'looked for .git',
      inGit ? null : 'Run `git init` so that changes can be reviewed and undone.',
    );

    const gitignorePath = join(root, '.gitignore');
    const ignored = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf8') : '';
    const lines = new Set(
      ignored
        .split('\n')
        .map(normalizeIgnore)
        .filter((l): l is string => l !== null),
    );
    const unignored = SENSITIVE_IGNORES.filter((pattern) => !lines.has(pattern));
    if (unignored.length === 0) {
      add('gitignore', 'ok', 'secret files are git-ignored', 'read .gitignore');
    } else {
      add(
        'gitignore',
        'warn',
        `.gitignore does not list: ${unignored.join(', ')}`,
        'read .gitignore',
        `Add ${unignored.join(', ')} to .gitignore so that secrets are not committed.`,
      );
    }
  }

  const claudeMd = join(root, 'CLAUDE.md');
  if (existsSync(claudeMd)) {
    const count = readFileSync(claudeMd, 'utf8').split('\n').length;
    if (count > CLAUDE_MD_MAX_LINES) {
      add(
        'CLAUDE.md',
        'warn',
        `CLAUDE.md has ${String(count)} lines (the limit is ${String(CLAUDE_MD_MAX_LINES)})`,
        'counted the lines of CLAUDE.md',
        'Move detail into skills or rules so that it stays short.',
      );
    } else {
      add(
        'CLAUDE.md',
        'ok',
        `CLAUDE.md is ${String(count)} lines`,
        'counted the lines of CLAUDE.md',
      );
    }
  }
  return checks;
}

interface ToolRow {
  id: string;
  role: string;
  state: ToolStatus['state'];
  version: string | null;
  minVersion: string | null;
  required: boolean;
  level: CheckLevel;
  /** How to get the tool, or null when it is fine. */
  fix: string | null;
}

interface ToolchainReport {
  stack: string;
  tools: ToolRow[];
}

/** The stack to report on: the option, else the project's config, else what is detected. */
async function resolveStack(root: string, option: string | undefined): Promise<string | null> {
  if (option !== undefined) return option;
  const config = await loadProjectConfig(root);
  if (config.status === 'ok' && config.config.stack !== null) return config.config.stack;
  return (await detectProject(root)).stacks[0] ?? null;
}

/** How to install a tool with the project's package manager, or the tool's own advice. */
function installHint(plan: ToolPlan | undefined): string | null {
  if (plan === undefined) return null;
  const { recipe } = plan;
  if (recipe?.run == null) return plan.tool.install;
  return [recipe.before, recipe.run].flatMap((c) => (c === null ? [] : [c.join(' ')])).join(' && ');
}

async function toolchainReport(root: string, stack: string, exec: Exec): Promise<ToolchainReport> {
  const toolchain = await loadToolchain(stack);
  const config = await loadProjectConfig(root);
  // The install command is the one of the project's package manager.
  const plans = await resolveTools(
    toolchain,
    root,
    config.status === 'ok' ? config.config.packageManager : null,
  );
  // The checks spawn a process each, so they run side by side.
  const checked = await Promise.all(
    toolchain.tools.map(async (tool) => ({ tool, status: await checkTool(tool, root, exec) })),
  );
  const tools: ToolRow[] = [];
  for (const { tool, status } of checked) {
    const ok = status.state === 'ok';
    // A missing or outdated tool the stack requires is a problem; an optional one only warns.
    const level: CheckLevel = ok ? 'ok' : tool.required ? 'fail' : 'warn';
    tools.push({
      id: tool.id,
      role: tool.role,
      state: status.state,
      version: status.state === 'missing' ? null : status.version,
      minVersion: tool.minVersion,
      required: tool.required,
      level,
      fix: ok ? null : installHint(plans.find((p) => p.tool === tool)),
    });
  }
  return { stack, tools };
}

interface ProjectSummary {
  /** The clonk version that set the project up. */
  setUpWith: string;
  preset: string | null;
  stack: string | null;
  scm: string | null;
  gitFlow: string | null;
}

interface FileProblem {
  path: string;
  health: FileHealth;
  /** What to do about it, or null when it is yours to keep. */
  fix: string | null;
}

interface FilesSummary {
  total: number;
  counts: Record<FileHealth, number>;
  /** Every tracked file that is not clean. */
  problems: FileProblem[];
}

interface Report {
  ok: boolean;
  /** The running clonk version. */
  version: string;
  project: ProjectSummary | null;
  files: FilesSummary | null;
  checks: Check[];
  toolchain: ToolchainReport | null;
  /** The one thing to do next. */
  next: string;
}

const HEALTHS: FileHealth[] = ['clean', 'outdated', 'modified', 'conflicted', 'missing'];
const FILE_FIX: Record<FileHealth, string | null> = {
  clean: null,
  modified: null,
  outdated: 'Run `clonk upgrade` to bring it up to date.',
  conflicted: 'Run `clonk upgrade` to merge the template changes with yours.',
  missing: 'Run `clonk repair` to restore it.',
};

function summarise(state: ProjectState): { project: ProjectSummary; files: FilesSummary } {
  const counts = Object.fromEntries(HEALTHS.map((h) => [h, 0])) as Record<FileHealth, number>;
  for (const file of state.files) counts[file.health] += 1;
  return {
    project: {
      setUpWith: state.manifest.clonkVersion,
      preset: state.config?.preset ?? null,
      stack: state.config?.stack ?? null,
      scm: state.config?.scm ?? null,
      gitFlow: state.config?.gitFlow ?? null,
    },
    files: {
      total: state.files.length,
      counts,
      problems: state.files
        .filter((f) => f.health !== 'clean')
        .map((f) => ({ path: f.path, health: f.health, fix: FILE_FIX[f.health] })),
    },
  };
}

function nextStep(
  counts: FilesSummary['counts'],
  configProblem: string | null,
  worst: CheckLevel,
): string {
  if (counts.missing > 0) return 'Run `clonk repair` to restore the missing files.';
  if (configProblem !== null) return 'Fix .clonk/config.json (see the checks above).';
  if (counts.conflicted > 0 || counts.outdated > 0) {
    return 'Run `clonk upgrade` to bring files up to date with the templates.';
  }
  if (worst === 'fail') return 'Resolve the failing checks above.';
  if (worst === 'warn') return 'Nothing is broken; see the warnings above for what to improve.';
  return 'Nothing to do. Everything is in sync.';
}

/** True while what the component merged into a file is still there, or its file still exists. */
function isInPlace(component: Component | undefined, file: FileState): boolean {
  if (file.local === null) return false;
  const fragment = component?.merge[file.path];
  if (fragment === undefined) return file.health !== 'missing';
  try {
    return jsonContains(JSON.parse(file.local) as Json, fragment);
  } catch {
    return false;
  }
}

/**
 * Checks the commands that installed components depend on. A missing command is a warning, but a
 * failure when the component's settings are still in place, because they would now break.
 */
async function commandChecks(
  root: string,
  catalog: Catalog,
  state: ProjectState,
  exec: Exec,
): Promise<Check[]> {
  const needed = new Map<string, { components: Set<string>; active: boolean }>();
  for (const file of state.files) {
    for (const id of file.entry.components) {
      const component = catalog.get(id);
      for (const command of component?.requiredCommands ?? []) {
        const entry = needed.get(command) ?? { components: new Set<string>(), active: false };
        entry.components.add(id);
        if (isInPlace(component, file)) entry.active = true;
        needed.set(command, entry);
      }
    }
  }
  const checks: Check[] = [];
  for (const [command, { components, active }] of needed) {
    const who = [...components].sort().join(', ');
    const detail = `ran \`command -v ${command}\`, needed by ${who}`;
    if (await commandExists(command, root, exec)) {
      checks.push({
        id: command,
        level: 'ok',
        title: `${command} is installed`,
        detail,
        fix: null,
      });
    } else {
      checks.push({
        id: command,
        level: active ? 'fail' : 'warn',
        title: `${command} is not installed, but ${who} needs it`,
        detail,
        fix: `Install ${command} yourself, or remove ${who} (\`clonk user restore\` undoes a setup).`,
      });
    }
  }
  return checks;
}

/** Runs every health check without changing anything. */
export async function collectReport(
  root: string,
  catalog: Catalog,
  options: { exec?: Exec; scope?: Scope; stack?: string; clonkVersion?: string } = {},
): Promise<Report> {
  const exec = options.exec ?? defaultExec;
  const scope = options.scope ?? 'project';
  const result = await inspectProject(root, catalog);
  let checks: Check[];
  let summary: ReturnType<typeof summarise> | null = null;
  let initNext = '';
  if (result.status === 'not-initialised') {
    checks = [
      {
        id: 'manifest',
        level: 'fail',
        title: 'no clonk setup here',
        detail: 'looked for .clonk/manifest.json',
        fix: scope === 'user' ? 'Run `clonk user init`.' : 'Run `clonk init`.',
      },
    ];
    initNext = scope === 'user' ? 'Run `clonk user init`.' : 'Run `clonk init`.';
  } else if (result.status === 'broken') {
    initNext = 'Run `clonk repair` to rebuild the install records.';
    checks = [
      {
        id: 'manifest',
        level: 'fail',
        title: `.clonk/manifest.json cannot be used: ${result.reason}`,
        detail: 'read .clonk/manifest.json',
        fix: 'Run `clonk repair` to rebuild it (the previous copy is in .clonk/backups/manifest.previous.json).',
      },
    ];
  } else {
    checks = stateChecks(root, result.state, scope, await isGitRepository(root));
    if (scope === 'user') checks.push(...(await commandChecks(root, catalog, result.state, exec)));
    summary = summarise(result.state);
  }
  const stack = scope === 'project' ? await resolveStack(root, options.stack) : null;
  const toolchain =
    stack !== null && isKnownStack(stack) ? await toolchainReport(root, stack, exec) : null;
  const levels = [...checks, ...(toolchain?.tools ?? [])].map((c) => c.level);
  const worst: CheckLevel = levels.includes('fail')
    ? 'fail'
    : levels.includes('warn')
      ? 'warn'
      : 'ok';
  const next =
    summary !== null && result.status === 'ok'
      ? nextStep(summary.files.counts, result.state.configProblem, worst)
      : initNext;
  return {
    ok: worst !== 'fail',
    version: options.clonkVersion ?? 'unknown',
    project: summary?.project ?? null,
    files: summary?.files ?? null,
    checks,
    toolchain,
    next,
  };
}

function toolDescription(tool: ToolRow): string {
  if (tool.state === 'ok') return tool.version ?? 'installed';
  if (tool.state === 'outdated') {
    return `${String(tool.version)}, need ${String(tool.minVersion)} or newer`;
  }
  return `not installed${tool.required ? '' : ' (optional)'}`;
}

/** Lays the report out as sections: Project, Files, Checks, Toolchain, Next step. */
export function renderReport(report: Report, fmt: Formatter): string {
  const out: string[] = [];
  const section = (title: string) => out.push('', fmt.heading(title));
  const indent = (text: string, by = 4) =>
    text
      .split('\n')
      .map((line) => ' '.repeat(by) + line)
      .join('\n');

  if (report.project !== null && report.files !== null) {
    const { project, files } = report;
    section('Project');
    out.push(
      indent(
        fmt.table(
          [
            [fmt.label('clonk'), `${report.version} (set up with ${project.setUpWith})`],
            [fmt.label('preset'), project.preset ?? 'unknown'],
            [fmt.label('stack'), project.stack ?? 'none'],
            [fmt.label('scm'), project.scm ?? 'unknown'],
            [
              fmt.label('git flow'),
              project.gitFlow === null ? 'unknown' : FLOW_NAMES[project.gitFlow as GitFlow],
            ],
          ],
          { width: 76 },
        ),
        2,
      ),
    );

    section('Files');
    const counted = HEALTHS.filter((h) => files.counts[h] > 0)
      .map((h) => `${String(files.counts[h])} ${h}`)
      .join(', ');
    out.push(`  ${String(files.total)} tracked${counted === '' ? '' : `: ${counted}`}`);
    const listed = files.problems.filter((f) => f.health !== 'clean');
    if (listed.length > 0) {
      const rows = listed.map((f) => [
        fmt.mark(f.health === 'missing' ? 'fail' : f.health === 'modified' ? 'info' : 'warn'),
        f.path,
        f.health,
        f.fix ?? fmt.dim('yours to keep'),
      ]);
      out.push(indent(fmt.table(rows, { width: 76 }), 2));
    }
  }

  section('Checks');
  for (const check of report.checks) {
    out.push(`  ${fmt.mark(check.level)} ${check.title}`);
    if (check.level !== 'ok') {
      out.push(fmt.dim(indent(fmt.wrap(`Looked at: ${check.detail}`, 70), 4)));
      if (check.fix !== null) out.push(indent(fmt.wrap(check.fix, 70), 4));
    }
  }

  if (report.toolchain !== null) {
    section(`Toolchain (${report.toolchain.stack})`);
    const rows = report.toolchain.tools.map((t) => [
      fmt.mark(t.level),
      t.role,
      t.id,
      toolDescription(t),
    ]);
    out.push(indent(fmt.table(rows, { width: 76 }), 2));
    for (const tool of report.toolchain.tools) {
      if (tool.fix === null) continue;
      out.push('', indent(fmt.box([tool.fix], tool.id, 76), 2));
    }
  }

  section('Next step');
  out.push(`  ${report.next}`);

  const all = [...report.checks, ...(report.toolchain?.tools ?? [])];
  const failed = all.filter((c) => c.level === 'fail').length;
  const warned = all.filter((c) => c.level === 'warn').length;
  out.push(
    '',
    failed > 0
      ? `${fmt.mark('fail')} ${String(failed)} problem(s), ${String(warned)} warning(s).`
      : warned > 0
        ? `${fmt.mark('warn')} No problems, ${String(warned)} warning(s).`
        : `${fmt.mark('ok')} All good.`,
  );
  return out.slice(1).join('\n');
}

/**
 * Implements `clonk doctor [--json] [--stack name]`. Exit code 1 if any check fails, including a
 * missing or outdated required tool; an optional tool only warns.
 */
export async function runDoctor(
  projectRoot: string,
  options: {
    json?: boolean;
    catalog?: Catalog;
    io?: CommandIO;
    exec?: Exec;
    scope?: Scope;
    stack?: string;
    clonkVersion?: string;
    formatter?: Formatter;
  } = {},
): Promise<number> {
  const io = options.io ?? defaultIO;
  if (options.stack !== undefined && !isKnownStack(options.stack)) {
    io.err(`clonk: unknown stack '${options.stack}'. Known stacks: python, typescript, go, rust.`);
    return 1;
  }
  const report = await collectReport(projectRoot, options.catalog ?? (await loadCatalog()), {
    ...(options.exec === undefined ? {} : { exec: options.exec }),
    ...(options.scope === undefined ? {} : { scope: options.scope }),
    ...(options.stack === undefined ? {} : { stack: options.stack }),
    ...(options.clonkVersion === undefined ? {} : { clonkVersion: options.clonkVersion }),
  });
  if (options.json === true) {
    io.out(JSON.stringify(report, null, 2));
  } else {
    io.out(renderReport(report, options.formatter ?? defaultFormatter()));
  }
  return report.ok ? 0 : 1;
}
