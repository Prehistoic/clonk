import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { STACKS } from './detect.js';
import { templatesDir } from './paths.js';

export const ROLES = [
  'lint',
  'format',
  'typecheck',
  'test',
  'sast',
  'deps-audit',
  'secrets',
] as const;
export type Role = (typeof ROLES)[number];
/** Roles where a missing tool must never be skipped silently. */
export const SECURITY_ROLES: readonly Role[] = ['sast', 'deps-audit', 'secrets'];

export interface Tool {
  id: string;
  role: Role;
  summary: string;
  why: string;
  /** The command that runs the tool, as an argument list (never passed through a shell). */
  run: string[];
  /** A command that succeeds when the tool is installed; its output is searched for a version. */
  check: string[];
  minVersion: string | null;
  required: boolean;
  /** The recommended way to get the tool. */
  install: string;
}

export interface Toolchain {
  stack: string;
  tools: Tool[];
  /** Hand-written, always-loaded language rules (`rule.md` next to the toolchain), if any. */
  rule: string | null;
}

export class ToolchainError extends Error {
  constructor(public readonly issues: string[]) {
    super(`invalid toolchain:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ToolchainError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] | null {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.every((v) => typeof v === 'string' && v !== '')
    ? (value as string[])
    : null;
}

function parseTools(source: string, raw: unknown, issues: string[]): Tool[] {
  if (!isRecord(raw) || !Array.isArray(raw['tools'])) {
    issues.push(`${source}: must contain a 'tools' list`);
    return [];
  }
  const tools: Tool[] = [];
  raw['tools'].forEach((entry: unknown, index) => {
    const where = `${source} tool #${String(index + 1)}`;
    if (!isRecord(entry)) {
      issues.push(`${where}: must be a mapping`);
      return;
    }
    const id = entry['id'];
    const label = typeof id === 'string' && id !== '' ? `${source} ${id}` : where;
    const before = issues.length;
    for (const key of ['id', 'summary', 'why', 'install'] as const) {
      const v = entry[key];
      if (typeof v !== 'string' || v.trim() === '') issues.push(`${label}: '${key}' is required`);
    }
    if (!(ROLES as readonly unknown[]).includes(entry['role'])) {
      issues.push(`${label}: 'role' must be one of ${ROLES.join(', ')}`);
    }
    const run = strings(entry['run']);
    const check = strings(entry['check']);
    if (run === null) issues.push(`${label}: 'run' must be a non-empty list of strings`);
    if (check === null) issues.push(`${label}: 'check' must be a non-empty list of strings`);
    const min = entry['minVersion'];
    if (min !== undefined && (typeof min !== 'string' || !/^\d+\.\d+(\.\d+)?$/.test(min))) {
      issues.push(`${label}: 'minVersion' must look like 1.2 or 1.2.3 (quote it in YAML)`);
    }
    if (typeof entry['required'] !== 'boolean')
      issues.push(`${label}: 'required' must be true or false`);
    if (issues.length > before || run === null || check === null) return;
    tools.push({
      id: entry['id'] as string,
      role: entry['role'] as Role,
      summary: (entry['summary'] as string).trim(),
      why: (entry['why'] as string).trim(),
      run,
      check,
      minVersion: typeof min === 'string' ? min : null,
      required: entry['required'] as boolean,
      install: (entry['install'] as string).trim(),
    });
  });
  return tools;
}

async function readYaml(file: string): Promise<unknown> {
  return parse(await readFile(file, 'utf8')) as unknown;
}

async function readRule(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** The toolchain for one stack: its own tools plus the ones every stack shares. */
export async function loadToolchain(
  stack: string,
  dir: string = join(templatesDir(), 'stacks'),
): Promise<Toolchain> {
  const issues: string[] = [];
  const own = parseTools(
    `${stack}/toolchain.yaml`,
    await readYaml(join(dir, stack, 'toolchain.yaml')),
    issues,
  );
  const common = parseTools(
    'common/toolchain.yaml',
    await readYaml(join(dir, 'common', 'toolchain.yaml')),
    issues,
  );
  const tools = [...own, ...common];
  const seen = new Set<string>();
  for (const tool of tools) {
    if (seen.has(tool.id)) issues.push(`${stack}: duplicate tool id '${tool.id}'`);
    seen.add(tool.id);
  }
  if (issues.length > 0) throw new ToolchainError(issues);
  return { stack, tools, rule: await readRule(join(dir, stack, 'rule.md')) };
}

export function isKnownStack(stack: string): boolean {
  return (STACKS as readonly string[]).includes(stack);
}

/** Compares dotted numeric versions; missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

export function extractVersion(output: string): string | null {
  return /(\d+\.\d+(?:\.\d+)?)/.exec(output)?.[1] ?? null;
}

export type ToolStatus =
  | { state: 'ok'; version: string | null }
  | { state: 'missing' }
  | { state: 'outdated'; version: string; minVersion: string };

export type Exec = (
  argv: readonly string[],
  cwd: string,
) => Promise<{ code: number; output: string }>;

export const defaultExec: Exec = (argv, cwd) =>
  new Promise((resolve) => {
    const [file, ...args] = argv;
    if (file === undefined) {
      resolve({ code: 127, output: '' });
      return;
    }
    execFile(
      file,
      args,
      { cwd, timeout: 20_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 127;
        resolve({ code, output: `${stdout}\n${stderr}` });
      },
    );
  });

/** Runs a tool's check command and decides whether the tool is usable. */
export async function checkTool(
  tool: Tool,
  cwd: string,
  exec: Exec = defaultExec,
): Promise<ToolStatus> {
  const result = await exec(tool.check, cwd);
  if (result.code !== 0) return { state: 'missing' };
  const version = extractVersion(result.output);
  if (tool.minVersion !== null) {
    if (version === null) return { state: 'ok', version: null };
    if (compareVersions(version, tool.minVersion) < 0) {
      return { state: 'outdated', version, minVersion: tool.minVersion };
    }
  }
  return { state: 'ok', version };
}

/** True when `command` is on the PATH, asked of the shell (`command -v` is a shell builtin). */
export async function commandExists(
  command: string,
  cwd: string,
  exec: Exec = defaultExec,
): Promise<boolean> {
  const result = await exec(['sh', '-c', 'command -v "$1"', 'sh', command], cwd);
  return result.code === 0;
}
