import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Catalog, loadCatalog } from '../core/catalog.js';
import { type ProjectState, inspectProject } from '../core/state.js';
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

export interface Report {
  ok: boolean;
  checks: Check[];
  toolchain: ToolchainReport | null;
}

/** Runs every health check without changing anything. */
export async function collectReport(
  root: string,
  catalog: Catalog,
  options: { exec?: Exec; scope?: Scope; stack?: string } = {},
): Promise<Report> {
  const exec = options.exec ?? defaultExec;
  const scope = options.scope ?? 'project';
  const result = await inspectProject(root, catalog);
  let checks: Check[];
  let strict = false;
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
  } else if (result.status === 'broken') {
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
  }
  const stack = scope === 'project' ? await resolveStack(root, options.stack) : null;
  const toolchain =
    stack !== null && isKnownStack(stack) ? await toolchainReport(root, stack, strict, exec) : null;
  const ok = ![...checks, ...(toolchain?.tools ?? [])].some((c) => c.level === 'fail');
  return { ok, checks, toolchain };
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
  });
  const all = [...report.checks, ...(report.toolchain?.tools ?? [])];
  const failed = all.filter((c) => c.level === 'fail').length;
  const warned = all.filter((c) => c.level === 'warn').length;

  if (options.json === true) {
    io.out(JSON.stringify(report, null, 2));
  } else {
    const lines = report.checks.map(
      (c) => `${MARK[c.level]}  ${c.title}${c.fix === null ? '' : `\n      ${c.fix}`}`,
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
