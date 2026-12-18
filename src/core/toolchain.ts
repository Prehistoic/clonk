import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter } from 'node:path';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { STACKS } from './detect.js';
import { readIfExists } from './fs-util.js';
import { isReadableManifest, requirementName } from './manifests.js';
import { localBinDir, templatesDir } from './paths.js';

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
  /**
   * How clonk can install the tool, one recipe per package manager (`uv`, `pip`, or
   * `default` when the stack has one). `install` above is what is shown when there is no recipe
   * for the project's manager.
   */
  installers: Record<string, Recipe>;
}

/**
 * One way to install a tool with one package manager. Exactly one of `run` and `download` is set.
 */
export interface Recipe {
  /** The command that installs the tool. */
  run: string[] | null;
  /** A pinned release archive clonk downloads, verifies and puts on the PATH instead. */
  download: Download | null;
  /** Creates the project's dependency file with `run` when it does not exist yet. */
  create: Creation | null;
  /** Run once before `run` (shared by tools that use the same command). */
  before: string[] | null;
  /** Run once after the `run` commands of every tool being installed (for example Go's). */
  after: string[] | null;
  /** Where the tool is listed so everyone who clones the project gets it. */
  declare: Declaration | null;
}

export interface Creation {
  file: string;
  run: string[];
}

export interface Declaration {
  file: string;
  /** The name the file lists the tool under; how clonk tells it is declared. */
  name: string;
  /** The line clonk adds to `file` itself; null when the install command writes the file. */
  line: string | null;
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
  const where = `${label}: 'download'`;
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

function optStrings(label: string, key: string, raw: unknown, issues: string[]): string[] | null {
  if (raw === undefined) return null;
  const list = strings(raw);
  if (list === null) issues.push(`${label}: '${key}' must be a non-empty list of strings`);
  return list;
}

function parseDeclare(label: string, raw: unknown, issues: string[]): Declaration | null {
  if (raw === undefined) return null;
  const file = isRecord(raw) ? raw['file'] : undefined;
  const name = isRecord(raw) ? raw['name'] : undefined;
  const line = isRecord(raw) ? raw['line'] : undefined;
  const where = `${label}: 'declare'`;
  if (typeof file !== 'string' || !isReadableManifest(file)) {
    issues.push(
      `${where} needs a 'file' clonk can read (requirements*.txt, pyproject.toml, package.json, go.mod or rust-toolchain.toml)`,
    );
    return null;
  }
  if (typeof line === 'string') {
    const derived = requirementName(line);
    if (derived === null || name !== undefined) {
      issues.push(`${where} with a 'line' starts it with the package name and has no 'name'`);
      return null;
    }
    return { file, name: derived, line };
  }
  if (typeof name !== 'string' || name === '' || line !== undefined) {
    issues.push(`${where} needs a 'name', or a 'line' for a file clonk writes`);
    return null;
  }
  return { file, name, line: null };
}

function parseCreate(label: string, raw: unknown, issues: string[]): Creation | null {
  if (raw === undefined) return null;
  const file = isRecord(raw) ? raw['file'] : undefined;
  const run = isRecord(raw) ? strings(raw['run']) : null;
  if (typeof file !== 'string' || file === '' || run === null) {
    issues.push(`${label}: 'create' needs a 'file' and a non-empty list of strings 'run'`);
    return null;
  }
  return { file, run };
}

function parseRecipe(label: string, raw: unknown, issues: string[]): Recipe | null {
  if (!isRecord(raw)) {
    issues.push(`${label} must be a mapping`);
    return null;
  }
  const before = issues.length;
  const run = optStrings(label, 'run', raw['run'], issues);
  const download = parseDownload(label, raw['download'], issues);
  if ((run === null) === (download === null) && issues.length === before) {
    issues.push(`${label} needs exactly one of 'run' and 'download'`);
  }
  const recipe: Recipe = {
    run,
    download,
    before: optStrings(label, 'before', raw['before'], issues),
    after: optStrings(label, 'after', raw['after'], issues),
    create: parseCreate(label, raw['create'], issues),
    declare: parseDeclare(label, raw['declare'], issues),
  };
  return issues.length > before ? null : recipe;
}

function parseInstallers(label: string, raw: unknown, issues: string[]): Record<string, Recipe> {
  if (raw === undefined) return {};
  if (!isRecord(raw) || Object.keys(raw).length === 0) {
    issues.push(`${label}: 'installers' must map a package manager to its recipe`);
    return {};
  }
  const installers: Record<string, Recipe> = {};
  for (const [manager, entry] of Object.entries(raw)) {
    const recipe = parseRecipe(`${label}: installer '${manager}'`, entry, issues);
    if (recipe !== null) installers[manager] = recipe;
  }
  return installers;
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
    const installers = parseInstallers(label, entry['installers'], issues);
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
      installers,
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

interface ExecOptions {
  /** Kill the command after this long (default 20 seconds). */
  timeoutMs?: number;
}

export type Exec = (
  argv: readonly string[],
  cwd: string,
  options?: ExecOptions,
) => Promise<{ code: number; output: string }>;

/** Long enough for a package manager to download and build a tool. */
const INSTALL_TIMEOUT_MS = 300_000;

/** True when `.clonk/config.json` records Poetry as the package manager. */
function usesPoetry(cwd: string): boolean {
  try {
    return /"packageManager"\s*:\s*"poetry"/.test(
      readFileSync(join(cwd, '.clonk', 'config.json'), 'utf8'),
    );
  } catch {
    // No config, or one that cannot be read: the project is not known to use Poetry.
    return false;
  }
}

/** The `bin` directory of a Poetry project's virtualenv, which Poetry keeps outside the project. */
function poetryBinDir(cwd: string, env: NodeJS.ProcessEnv): string | null {
  if (existsSync(join(cwd, '.venv', 'bin')) || !usesPoetry(cwd)) return null;
  try {
    const path = execFileSync('poetry', ['env', 'info', '--path'], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return path === '' ? null : join(path, 'bin');
  } catch {
    // Poetry is not installed or has no environment yet; the tool check will say so.
    return null;
  }
}

/**
 * Where tools that `clonk init` installs end up: the project's virtualenv (Poetry's too), Go's bin
 * directory and Cargo's. None of them is on the PATH by default, so checks and the run-tool hook add them.
 */
export function toolPath(cwd: string, env: NodeJS.ProcessEnv = process.env): string {
  const home = env['HOME'] ?? homedir();
  const dirs = [
    join(cwd, '.venv', 'bin'),
    poetryBinDir(cwd, env) ?? '',
    env['GOBIN'] ?? join(env['GOPATH'] ?? join(home, 'go'), 'bin'),
    join(home, '.cargo', 'bin'),
    localBinDir(home),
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
interface InstallResult {
  command: string[];
  tools: string[];
  ok: boolean;
  /** The last line the command printed, for a failure message. */
  detail: string;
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
