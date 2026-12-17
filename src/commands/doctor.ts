import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Catalog, loadCatalog } from '../core/catalog.js';
import { type FileHealth, type ProjectState, inspectProject } from '../core/state.js';
import { loadProjectConfig } from '../core/config.js';
import { detectProject } from '../core/detect.js';
import {
  type Exec,
  type ToolStatus,
  SECURITY_ROLES,
  checkTool,
  defaultExec,
  isKnownStack,
  loadToolchain,
} from '../core/toolchain.js';
import { type CommandIO, defaultIO } from './io.js';

export type CheckLevel = 'ok' | 'warn' | 'fail';
export interface Check {
  id: string;
  level: CheckLevel;
  /** One line: what is the case. */
  title: string;
  /** What was looked at. */
  detail: string;
  /** What to do about it, or null when nothing is needed. */
  fix: string | null;
}

export type Scope = 'project' | 'user';
export const CLAUDE_MD_MAX_LINES = 200;
const SENSITIVE_IGNORES = ['.env', '*.pem', '*.key'];

/** Reduces a .gitignore line to a comparable pattern, or null for blanks, comments and negations. */
function normalizeIgnore(line: string): string | null {
  let pattern = line.trim();
  if (pattern === '' || pattern.startsWith('#') || pattern.startsWith('!')) return null;
  pattern = pattern.replace(/^\/+/, '').replace(/\/+$/, '');
  while (pattern.startsWith('**/')) pattern = pattern.slice(3);
  return pattern === '' ? null : pattern;
}

function stateChecks(root: string, state: ProjectState, scope: Scope): Check[] {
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
      'Update clonk, or run `clonk delete` to remove what it installed.',
    );
  }

  if (scope === 'project') {
    const inGit = existsSync(join(root, '.git'));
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

export interface ToolRow {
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

export interface ToolchainReport {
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

async function toolchainReport(
  root: string,
  stack: string,
  strict: boolean,
  exec: Exec,
): Promise<ToolchainReport> {
  const toolchain = await loadToolchain(stack);
  const tools: ToolRow[] = [];
  for (const tool of toolchain.tools) {
    const status = await checkTool(tool, root, exec);
    const ok = status.state === 'ok';
    // A missing tool is a warning; only the strict profile makes a missing security tool fail.
    const level: CheckLevel = ok
      ? 'ok'
      : strict && SECURITY_ROLES.includes(tool.role)
        ? 'fail'
        : 'warn';
    tools.push({
      id: tool.id,
      role: tool.role,
      state: status.state,
      version: status.state === 'missing' ? null : status.version,
      minVersion: tool.minVersion,
      required: tool.required,
      level,
      fix: ok ? null : tool.install,
    });
  }
  return { stack, tools };
}

export interface ProjectSummary {
  /** The clonk version that set the project up. */
  setUpWith: string;
  preset: string | null;
  stack: string | null;
  scm: string | null;
}

export interface FileProblem {
  path: string;
  health: FileHealth;
  /** What to do about it, or null when it is yours to keep. */
  fix: string | null;
}

export interface FilesSummary {
  total: number;
  counts: Record<FileHealth, number>;
  /** Every tracked file that is not clean. */
  problems: FileProblem[];
}

export interface Report {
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
  files: FilesSummary,
  state: ProjectState,
  failed: boolean,
  warned: boolean,
): string {
  const { counts } = files;
  if (counts.missing > 0) return 'Run `clonk repair` to restore the missing files.';
  if (state.configProblem !== null) return 'Fix .clonk/config.json (see the checks above).';
  if (counts.conflicted > 0 || counts.outdated > 0) {
    return 'Run `clonk upgrade` to bring files up to date with the templates.';
  }
  if (failed) return 'Resolve the failing checks above.';
  if (warned) return 'Nothing is broken; see the warnings above for what to improve.';
  return 'Nothing to do. Everything is in sync.';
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
  let strict = false;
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
    checks = stateChecks(root, result.state, scope);
    strict = result.state.config?.profile === 'strict';
    summary = summarise(result.state);
  }
  const stack = scope === 'project' ? await resolveStack(root, options.stack) : null;
  const toolchain =
    stack !== null && isKnownStack(stack) ? await toolchainReport(root, stack, strict, exec) : null;
  const levels = [...checks, ...(toolchain?.tools ?? [])].map((c) => c.level);
  const failed = levels.includes('fail');
  const next =
    summary !== null && result.status === 'ok'
      ? nextStep(summary.files, result.state, failed, levels.includes('warn'))
      : initNext;
  return {
    ok: !failed,
    version: options.clonkVersion ?? 'unknown',
    project: summary?.project ?? null,
    files: summary?.files ?? null,
    checks,
    toolchain,
    next,
  };
}

const MARK: Record<CheckLevel, string> = { ok: 'ok  ', warn: 'warn', fail: 'FAIL' };

function toolLine(tool: ToolRow): string {
  const name = `${tool.role.padEnd(10)} ${tool.id}`;
  if (tool.state === 'ok') return `${name}${tool.version === null ? '' : ` ${tool.version}`}`;
  if (tool.state === 'outdated') {
    return `${name} ${String(tool.version)} (need ${String(tool.minVersion)} or newer)`;
  }
  return `${name} is not installed${tool.required ? '' : ' (optional)'}`;
}

/**
 * Implements `clonk doctor [--json] [--stack name]`. Exit code 1 if any check fails; a missing
 * tool only warns, except for a security tool under the strict profile.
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
  const all = [...report.checks, ...(report.toolchain?.tools ?? [])];
  const failed = all.filter((c) => c.level === 'fail').length;
  const warned = all.filter((c) => c.level === 'warn').length;

  if (options.json === true) {
    io.out(JSON.stringify(report, null, 2));
  } else {
    const lines: string[] = [];
    if (report.project !== null && report.files !== null) {
      const { project, files } = report;
      const counted = HEALTHS.filter((h) => files.counts[h] > 0)
        .map((h) => `${String(files.counts[h])} ${h}`)
        .join(', ');
      lines.push(
        `clonk ${report.version} (project set up with ${project.setUpWith})`,
        `preset: ${project.preset ?? 'unknown'}  stack: ${project.stack ?? 'none'}  scm: ${project.scm ?? 'unknown'}`,
        `files:  ${String(files.total)} tracked${counted === '' ? '' : ` (${counted})`}`,
        '',
      );
      for (const f of files.problems) {
        if (f.health !== 'modified')
          lines.push(`  ${f.health}: ${f.path}${f.fix === null ? '' : ` - ${f.fix}`}`);
      }
      if (files.problems.some((f) => f.health !== 'modified')) lines.push('');
    }
    lines.push(
      ...report.checks.map(
        (c) => `${MARK[c.level]}  ${c.title}${c.fix === null ? '' : `\n      ${c.fix}`}`,
      ),
    );
    if (report.toolchain !== null) {
      lines.push('', `Toolchain for ${report.toolchain.stack}:`);
      for (const tool of report.toolchain.tools) {
        lines.push(
          `${MARK[tool.level]}  ${toolLine(tool)}${tool.fix === null ? '' : `\n      Install: ${tool.fix}`}`,
        );
      }
    }
    io.out(lines.join('\n'));
    io.out(`\nNext: ${report.next}`);
    io.out(
      failed > 0
        ? `\n${String(failed)} problem(s), ${String(warned)} warning(s).`
        : warned > 0
          ? `\nNo problems, ${String(warned)} warning(s).`
          : '\nAll good.',
    );
  }
  return failed > 0 ? 1 : 0;
}
