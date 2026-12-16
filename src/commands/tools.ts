import { loadProjectConfig } from '../core/config.js';
import { detectProject } from '../core/detect.js';
import {
  type Exec,
  type Tool,
  type ToolStatus,
  checkTool,
  defaultExec,
  isKnownStack,
  loadToolchain,
} from '../core/toolchain.js';
import { type CommandIO, defaultIO } from './io.js';

/** The stack to report on: the option, else the project's config, else what is detected. */
async function resolveStack(
  projectRoot: string,
  option: string | undefined,
): Promise<string | null> {
  if (option !== undefined) return option;
  const config = await loadProjectConfig(projectRoot);
  if (config.status === 'ok' && config.config.stack !== null) return config.config.stack;
  return (await detectProject(projectRoot)).stacks[0] ?? null;
}

function describe(tool: Tool, status: ToolStatus): string {
  const head = `${tool.role.padEnd(10)} ${tool.id}`;
  if (status.state === 'ok') {
    return `ok       ${head}${status.version === null ? '' : ` ${status.version}`}`;
  }
  if (status.state === 'outdated') {
    return `OLD      ${head} ${status.version} (need ${status.minVersion} or newer)`;
  }
  return `MISSING  ${head}${tool.required ? '' : ' (optional)'}`;
}

/**
 * `clonk tools [--stack name]`: which tools the stack's hooks, CI and docs rely on, whether each
 * is installed here, and the install commands for the ones that are not. Exit 1 if a required
 * tool is missing or too old.
 */
export async function runTools(options: {
  projectRoot: string;
  stack?: string;
  exec?: Exec;
  io?: CommandIO;
}): Promise<number> {
  const io = options.io ?? defaultIO;
  const exec = options.exec ?? defaultExec;
  const stack = await resolveStack(options.projectRoot, options.stack);
  if (stack === null) {
    io.err(
      'clonk: no stack found. Run it in a project with a pyproject.toml, package.json, go.mod or Cargo.toml, or pass --stack.',
    );
    return 1;
  }
  if (!isKnownStack(stack)) {
    io.err(`clonk: unknown stack '${stack}'. Known stacks: python, typescript, go, rust.`);
    return 1;
  }
  const toolchain = await loadToolchain(stack);
  const lines: string[] = [`Toolchain for ${stack}:`];
  const fixes: string[] = [];
  let blocking = false;
  for (const tool of toolchain.tools) {
    const status = await checkTool(tool, options.projectRoot, exec);
    lines.push(describe(tool, status));
    if (status.state !== 'ok') {
      fixes.push(`# ${tool.id}\n${tool.install}`);
      if (tool.required) blocking = true;
    }
  }
  if (fixes.length > 0) lines.push('', 'To install what is missing:', ...fixes);
  io.out(lines.join('\n'));
  return blocking ? 1 : 0;
}
