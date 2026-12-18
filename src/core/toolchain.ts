import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter } from 'node:path';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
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
  /** The same as `install`, as an argument list clonk can run, when there is such a command. */
  installRun: string[] | null;
  /** A pinned release archive clonk can download, verify and put on the PATH, when there is one. */
  installDownload: Download | null;
  /**
   * What to do instead of `installRun` in a project that is not a uv project (no `[project]`
   * table in pyproject.toml): add `line` to `file`, so the tool is declared for everyone who
   * clones the project, then `prepare` once and `run` once.
   */
  installFallback: { file: string; line: string; prepare: string[]; run: string[] } | null;
  /** Where the tool is recorded once installed, so clonk can tell it is declared for the team. */
  declaredIn: { file: string; contains: string } | null;
  /** Run once after the `installRun` commands of every tool being installed (for example Go's). */
  installAfter: string[] | null;
}

/** A tool distributed as a `.tar.gz` that holds one binary, with a checksum per CPU architecture. */
export interface Download {
  /** The binary inside the archive, which is also its file name once installed. */
  binary: string;
  /** Keyed by Node's `process.arch` (`x64`, `arm64`). */
  assets: Record<string, { url: string; sha256: string }>;
}

export interface Toolchain {
  stack: string;
  tools: Tool[];
  /** Hand-written, always-loaded language rules (`rule.md` next to the toolchain), if any. */
  rule: string | null;
  /** Config files for the stack's tools (`configs/` next to the toolchain), by project path. */
  configs: { path: string; content: string }[];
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

function parseDownload(label: string, raw: unknown, issues: string[]): Download | null {
  if (raw === undefined) return null;
  const where = `${label}: 'installDownload'`;
  if (!isRecord(raw) || typeof raw['binary'] !== 'string' || !isRecord(raw['assets'])) {
    issues.push(`${where} needs a 'binary' and a list of 'assets'`);
    return null;
  }
  const assets: Download['assets'] = {};
  for (const [arch, asset] of Object.entries(raw['assets'])) {
    const url: unknown = isRecord(asset) ? asset['url'] : undefined;
    const sha256: unknown = isRecord(asset) ? asset['sha256'] : undefined;
    if (typeof url !== 'string' || !url.startsWith('https://')) {
      issues.push(`${where} ${arch}: 'url' must be an https URL`);
    } else if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
      issues.push(`${where} ${arch}: 'sha256' must be 64 lowercase hex digits`);
    } else {
      assets[arch] = { url, sha256 };
    }
  }
  return { binary: raw['binary'], assets };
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
    const installRun = entry['installRun'] === undefined ? null : strings(entry['installRun']);
    if (entry['installRun'] !== undefined && installRun === null) {
      issues.push(`${label}: 'installRun' must be a non-empty list of strings`);
    }
    const fallbackRaw = entry['installFallback'];
    let installFallback: Tool['installFallback'] = null;
    if (fallbackRaw !== undefined) {
      const file = isRecord(fallbackRaw) ? fallbackRaw['file'] : undefined;
      const line = isRecord(fallbackRaw) ? fallbackRaw['line'] : undefined;
      const prepare = isRecord(fallbackRaw) ? strings(fallbackRaw['prepare']) : null;
      const fallbackRun = isRecord(fallbackRaw) ? strings(fallbackRaw['run']) : null;
      if (
        typeof file !== 'string' ||
        typeof line !== 'string' ||
        prepare === null ||
        fallbackRun === null
      ) {
        issues.push(`${label}: 'installFallback' needs 'file', 'line', 'prepare' and 'run'`);
      } else {
        installFallback = { file, line, prepare, run: fallbackRun };
      }
    }
    const declaredRaw = entry['declaredIn'];
    let declaredIn: Tool['declaredIn'] = null;
    if (declaredRaw !== undefined) {
      const file = isRecord(declaredRaw) ? declaredRaw['file'] : undefined;
      const contains = isRecord(declaredRaw) ? declaredRaw['contains'] : undefined;
      if (typeof file !== 'string' || typeof contains !== 'string' || contains === '') {
        issues.push(`${label}: 'declaredIn' needs 'file' and 'contains'`);
      } else {
        declaredIn = { file, contains };
      }
    }
    const installAfter =
      entry['installAfter'] === undefined ? null : strings(entry['installAfter']);
    if (entry['installAfter'] !== undefined && installAfter === null) {
      issues.push(`${label}: 'installAfter' must be a non-empty list of strings`);
    }
    const installDownload = parseDownload(label, entry['installDownload'], issues);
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
      installRun,
      installDownload,
      installFallback,
      installAfter,
      declaredIn,
    });
  });
  return tools;
}

async function readYaml(file: string): Promise<unknown> {
  return parse(await readFile(file, 'utf8')) as unknown;
}

async function readConfigs(dir: string): Promise<{ path: string; content: string }[]> {
  let names: string[];
  try {
    names = await readdir(dir, { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const files: { path: string; content: string }[] = [];
  for (const name of names.sort()) {
    const info = await stat(join(dir, name));
    if (info.isFile()) files.push({ path: name, content: await readFile(join(dir, name), 'utf8') });
  }
  return files;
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
  return {
    stack,
    tools,
    rule: await readIfExists(join(dir, stack, 'rule.md')),
    configs: await readConfigs(join(dir, stack, 'configs')),
  };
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

export interface ExecOptions {
  /** Kill the command after this long (default 20 seconds). */
  timeoutMs?: number;
}

export type Exec = (
  argv: readonly string[],
  cwd: string,
  options?: ExecOptions,
) => Promise<{ code: number; output: string }>;

/** Long enough for a package manager to download and build a tool. */
export const INSTALL_TIMEOUT_MS = 300_000;

/**
 * Where tools that `clonk init` installs end up: the project's virtualenv, Go's bin directory and
 * Cargo's. None of them is on the PATH by default, so checks and the run-tool hook add them.
 */
export function toolPath(cwd: string, env: NodeJS.ProcessEnv = process.env): string {
  const home = env['HOME'] ?? homedir();
  const dirs = [
    join(cwd, '.venv', 'bin'),
    env['GOBIN'] ?? join(env['GOPATH'] ?? join(home, 'go'), 'bin'),
    join(home, '.cargo', 'bin'),
    join(home, '.local', 'bin'),
  ].filter((dir) => existsSync(dir));
  return [...dirs, env['PATH'] ?? ''].join(delimiter);
}

export const defaultExec: Exec = (argv, cwd, { timeoutMs = 20_000 } = {}) =>
  new Promise((resolve) => {
    const [file, ...args] = argv;
    if (file === undefined) {
      resolve({ code: 127, output: '' });
      return;
    }
    execFile(
      file,
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, PATH: toolPath(cwd) },
      },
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

/** What `installMissing` did with one command. */
export interface InstallResult {
  command: string[];
  tools: string[];
  ok: boolean;
  /** The last line the command printed, for a failure message. */
  detail: string;
}

/** True when pyproject.toml has a `[project]` table, which is what `uv add` needs. */
async function isUvProject(cwd: string): Promise<boolean> {
  try {
    return /^\[project\]/m.test(await readFile(join(cwd, 'pyproject.toml'), 'utf8'));
  } catch {
    return false;
  }
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

type Reader = (path: string) => Promise<string | null>;

/** Reads each file once per call, however many tools ask about it. */
function memoReader(): Reader {
  const cache = new Map<string, Promise<string | null>>();
  return (path) => {
    const hit = cache.get(path);
    if (hit !== undefined) return hit;
    const read = readIfExists(path);
    cache.set(path, read);
    return read;
  };
}

/** True when the project's own dependency files already list the tool. */
async function isDeclared(
  tool: Tool,
  cwd: string,
  uvProject: boolean,
  read: Reader,
): Promise<boolean> {
  if (tool.installFallback !== null && !uvProject) {
    const { file, line } = tool.installFallback;
    const names = ((await read(join(cwd, file))) ?? '').split('\n').map(requirementName);
    return names.includes(requirementName(line));
  }
  if (tool.declaredIn === null) return true;
  const text = await read(join(cwd, tool.declaredIn.file));
  return text?.includes(tool.declaredIn.contains) ?? false;
}

/**
 * Lines that go into dependency files `clonk` can write itself (Python outside a uv project), for
 * every tool of the stack whether or not it is installed here, so the whole team gets them.
 */
export async function fileDeclarations(
  toolchain: Toolchain,
  cwd: string,
): Promise<Map<string, string[]>> {
  const declarations = new Map<string, string[]>();
  if (await isUvProject(cwd)) return declarations;
  for (const tool of toolchain.tools) {
    if (tool.installFallback === null) continue;
    const { file, line } = tool.installFallback;
    const lines = declarations.get(file) ?? [];
    if (!lines.includes(line)) declarations.set(file, [...lines, line]);
  }
  return declarations;
}

/**
 * The dependency files that will list the stack's tools, with who writes them: clonk itself
 * (`requirements-dev.txt`) or the install command (`package.json`, `pyproject.toml`, `go.mod`).
 * Only files that are missing at least one tool are returned.
 */
export async function manifestFiles(
  toolchain: Toolchain,
  cwd: string,
): Promise<{ file: string; writtenByClonk: boolean }[]> {
  const uvProject = await isUvProject(cwd);
  const read = memoReader();
  const files = new Map<string, boolean>();
  for (const tool of toolchain.tools) {
    if (await isDeclared(tool, cwd, uvProject, read)) continue;
    if (tool.installFallback !== null && !uvProject) files.set(tool.installFallback.file, true);
    else if (tool.declaredIn !== null && !files.has(tool.declaredIn.file)) {
      files.set(tool.declaredIn.file, false);
    }
  }
  return [...files].map(([file, writtenByClonk]) => ({ file, writtenByClonk }));
}

/**
 * What is left to do after the files are written: the tools that are missing here or not yet
 * recorded in the project's dependency files, and the commands that fix both.
 */
export async function findMissing(
  toolchain: Toolchain,
  cwd: string,
  exec: Exec = defaultExec,
): Promise<{
  missing: Tool[];
  commands: { command: string[]; tools: string[] }[];
  downloads: Tool[];
}> {
  const uvProject = await isUvProject(cwd);
  const read = memoReader();
  // The checks spawn a process each, so they run side by side.
  const states = await Promise.all(
    toolchain.tools.map(async (tool) => ({
      tool,
      absent: (await checkTool(tool, cwd, exec)).state !== 'ok',
      declared: await isDeclared(tool, cwd, uvProject, read),
    })),
  );
  const missing = states.filter((s) => s.absent).map((s) => s.tool);
  const needed = states.filter((s) => s.absent || !s.declared).map((s) => s.tool);
  // Tools that share a command (ruff and ruff-format) are installed once.
  const byCommand = new Map<string, { command: string[]; tools: string[] }>();
  const add = (command: string[], tool?: string) => {
    const key = command.join('\0');
    const entry = byCommand.get(key) ?? { command, tools: [] };
    if (tool !== undefined && !entry.tools.includes(tool)) entry.tools.push(tool);
    byCommand.set(key, entry);
  };
  const after: string[][] = [];
  for (const tool of needed) {
    if (tool.installFallback !== null && !uvProject) {
      // The file already lists it; only the virtualenv install is left.
      add(tool.installFallback.prepare);
      add(tool.installFallback.run, tool.id);
    } else if (tool.installRun !== null) {
      add(tool.installRun, tool.id);
      if (tool.installAfter !== null) after.push(tool.installAfter);
    }
  }
  for (const command of after) add(command);
  return {
    missing,
    commands: [...byCommand.values()],
    downloads: missing.filter((tool) => tool.installDownload !== null),
  };
}

/** Runs one install command; a failure is reported, never thrown. */
export async function runInstall(
  command: string[],
  tools: string[],
  cwd: string,
  exec: Exec = defaultExec,
): Promise<InstallResult> {
  const result = await exec(command, cwd, { timeoutMs: INSTALL_TIMEOUT_MS });
  const last =
    result.output
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .pop() ?? '';
  return {
    command,
    tools,
    ok: result.code === 0,
    detail:
      result.code === 0 ? '' : result.code === 127 ? `${command[0] ?? ''} was not found` : last,
  };
}

/** The package name at the start of a requirements line (`ruff>=0.6` -> `ruff`). */
function requirementName(line: string): string {
  return /^[A-Za-z0-9._-]+/.exec(line.trim())?.[0].toLowerCase() ?? line.trim();
}

/**
 * Adds the lines that are not there yet to a dependency file, creating it when needed. A package
 * that is already listed, at any version, is left as the project has it.
 */
export async function declareLines(
  cwd: string,
  file: string,
  lines: readonly string[],
): Promise<void> {
  const path = join(cwd, file);
  const current = (await readIfExists(path)) ?? '';
  const have = new Set(current.split('\n').map(requirementName));
  const missing = lines.filter((line) => !have.has(requirementName(line)));
  if (missing.length === 0) return;
  const header = current === '' ? '# Development tools, declared by clonk.\n' : '';
  const sep = current === '' || current.endsWith('\n') ? '' : '\n';
  await writeFile(path, `${current}${sep}${header}${missing.join('\n')}\n`);
}
