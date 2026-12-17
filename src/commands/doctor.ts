import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Catalog, loadCatalog } from '../core/catalog.js';
import { type ProjectState, inspectProject } from '../core/state.js';
import type { ProjectConfig } from '../core/config.js';
import {
  type Exec,
  SECURITY_ROLES,
  checkTool,
  defaultExec,
  isKnownStack,
  loadToolchain,
} from '../core/toolchain.js';
import { type CommandIO, defaultIO } from './io.js';

export type CheckLevel = 'ok' | 'warn' | 'fail';
export interface Check {
  name: string;
  level: CheckLevel;
  message: string;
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
  const add = (name: string, level: CheckLevel, message: string) =>
    checks.push({ name, level, message });

  add('manifest', 'ok', `${String(state.files.length)} files tracked`);
  if (state.configProblem === null) add('config', 'ok', '.clonk/config.json is valid');
  else add('config', 'fail', state.configProblem);

  for (const file of state.files) {
    for (const problem of file.problems) add(file.path, 'fail', `${file.path} ${problem}`);
    if (file.health === 'missing') {
      add(file.path, 'fail', `${file.path} is missing (or clonk's part of it was removed)`);
    } else if (file.health === 'conflicted') {
      add(file.path, 'warn', `${file.path} was changed by you and by the templates`);
    } else if (file.health === 'outdated') {
      add(file.path, 'warn', `${file.path} has a newer template available`);
    }
    // 'modified' is the user's right and is reported by `clonk diff`, not as a problem.
  }
  if (state.unknownComponents.length > 0) {
    add(
      'components',
      'warn',
      `installed components this clonk no longer ships: ${state.unknownComponents.join(', ')}`,
    );
  }

  if (scope === 'project') {
    add(
      'git',
      existsSync(join(root, '.git')) ? 'ok' : 'warn',
      existsSync(join(root, '.git')) ? 'inside a git repository' : 'not a git repository',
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
    if (unignored.length === 0) add('gitignore', 'ok', 'secret files are git-ignored');
    else add('gitignore', 'warn', `.gitignore does not list: ${unignored.join(', ')}`);
  }

  const claudeMd = join(root, 'CLAUDE.md');
  if (existsSync(claudeMd)) {
    const count = readFileSync(claudeMd, 'utf8').split('\n').length;
    if (count > CLAUDE_MD_MAX_LINES) {
      add(
        'CLAUDE.md',
        'warn',
        `CLAUDE.md has ${String(count)} lines; keep it under ${String(CLAUDE_MD_MAX_LINES)} and move detail into skills or rules`,
      );
    } else add('CLAUDE.md', 'ok', `CLAUDE.md is ${String(count)} lines`);
  }
  return checks;
}

async function toolChecks(root: string, config: ProjectConfig, exec: Exec): Promise<Check[]> {
  if (config.stack === null || !isKnownStack(config.stack)) return [];
  const toolchain = await loadToolchain(config.stack);
  const checks: Check[] = [];
  for (const tool of toolchain.tools) {
    const status = await checkTool(tool, root, exec);
    if (status.state === 'ok') {
      checks.push({
        name: tool.id,
        level: 'ok',
        message: `${tool.id} (${tool.role}) is installed`,
      });
      continue;
    }
    const strictSecurity = config.profile === 'strict' && SECURITY_ROLES.includes(tool.role);
    const problem =
      status.state === 'outdated'
        ? `${tool.id} ${status.version} is older than the required ${status.minVersion}`
        : `${tool.id} (${tool.role}) is not installed`;
    checks.push({
      name: tool.id,
      level: strictSecurity ? 'fail' : 'warn',
      message: `${problem}. Install: ${tool.install}`,
    });
  }
  return checks;
}

/** Runs every health check without changing anything. */
export async function collectChecks(
  root: string,
  catalog: Catalog,
  exec: Exec = defaultExec,
  scope: Scope = 'project',
): Promise<Check[]> {
  const result = await inspectProject(root, catalog);
  if (result.status === 'not-initialised') {
    return [
      {
        name: 'manifest',
        level: 'fail',
        message:
          scope === 'user'
            ? 'no clonk setup here; run `clonk user init`'
            : 'no clonk setup here; run `clonk init`',
      },
    ];
  }
  if (result.status === 'broken') {
    return [
      {
        name: 'manifest',
        level: 'fail',
        message: `.clonk/manifest.json cannot be used: ${result.reason}. Run \`clonk repair\` to rebuild it (the previous copy is in .clonk/backups/manifest.previous.json).`,
      },
    ];
  }
  const checks = stateChecks(root, result.state, scope);
  if (result.state.config !== null)
    checks.push(...(await toolChecks(root, result.state.config, exec)));
  return checks;
}

const MARK: Record<CheckLevel, string> = { ok: 'ok  ', warn: 'warn', fail: 'FAIL' };

/** Implements `clonk doctor [--json]`. Exit code 1 if any check fails. */
export async function runDoctor(
  projectRoot: string,
  options: {
    json?: boolean;
    catalog?: Catalog;
    io?: CommandIO;
    exec?: Exec;
    scope?: Scope;
  } = {},
): Promise<number> {
  const io = options.io ?? defaultIO;
  const checks = await collectChecks(
    projectRoot,
    options.catalog ?? (await loadCatalog()),
    options.exec,
    options.scope,
  );
  const failed = checks.filter((c) => c.level === 'fail').length;
  const warned = checks.filter((c) => c.level === 'warn').length;

  if (options.json === true) {
    io.out(JSON.stringify({ ok: failed === 0, checks }, null, 2));
  } else {
    io.out(checks.map((c) => `${MARK[c.level]}  ${c.message}`).join('\n'));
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
