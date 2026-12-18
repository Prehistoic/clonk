import { join } from 'node:path';
import { readIfExists } from './fs-util.js';
import { listsName } from './manifests.js';
import {
  type Exec,
  type Recipe,
  type Tool,
  type Toolchain,
  checkTool,
  defaultExec,
} from './toolchain.js';

/** The manager used when a stack has one way to install its tools. */
const DEFAULT_MANAGER = 'default';

/**
 * One tool resolved against one project: which recipe applies and whether the project's own
 * dependency file already lists it. Every question about installing or declaring tools is
 * answered from this, so the rules for choosing a recipe live in `resolveTools` and nowhere else.
 */
export interface ToolPlan {
  tool: Tool;
  /** The package manager the recipe was chosen for. */
  manager: string;
  /** How clonk installs it here, or null when the user has to (the tool's `install` text). */
  recipe: Recipe | null;
  /** True when the dependency file already lists the tool, or the tool needs no declaring. */
  declared: boolean;
}

/** True when pyproject.toml has a `[project]` table, which is what `uv add` needs. */
async function isUvProject(cwd: string): Promise<boolean> {
  return /^\[project\]/m.test((await readIfExists(join(cwd, 'pyproject.toml'))) ?? '');
}

/**
 * The package manager that installs a stack's tools in this project. A Python project with a
 * `[project]` table is managed by uv; any other lists its tools in requirements-dev.txt, installed with pip.
 */
export async function managerFor(stack: string, cwd: string): Promise<string> {
  if (stack !== 'python') return DEFAULT_MANAGER;
  return (await isUvProject(cwd)) ? 'uv' : 'pip';
}

/** Resolves every tool of the toolchain once. Reads the project, writes nothing. */
export async function resolveTools(toolchain: Toolchain, cwd: string): Promise<ToolPlan[]> {
  const manager = await managerFor(toolchain.stack, cwd);
  // Each dependency file is read once, however many tools ask about it.
  const texts = new Map<string, Promise<string | null>>();
  const read = (file: string) => {
    const hit = texts.get(file) ?? readIfExists(join(cwd, file));
    texts.set(file, hit);
    return hit;
  };
  return Promise.all(
    toolchain.tools.map(async (tool) => {
      const recipe = tool.installers[manager] ?? tool.installers[DEFAULT_MANAGER] ?? null;
      const declare = recipe?.declare ?? null;
      const text = declare === null ? null : await read(declare.file);
      return {
        tool,
        manager,
        recipe,
        declared:
          declare === null || (text !== null && listsName(declare.file, text, declare.name)),
      };
    }),
  );
}

/** True when clonk, not the install command, writes the line that declares the tool. */
function writtenByClonk(plan: ToolPlan): boolean {
  return plan.recipe?.declare?.line != null;
}

/**
 * Lines that go into dependency files `clonk` writes itself (Python outside a uv project), for
 * every tool of the stack whether or not it is installed here, so the whole team gets them.
 */
export function fileDeclarations(plans: readonly ToolPlan[]): Map<string, string[]> {
  const declarations = new Map<string, string[]>();
  for (const { recipe } of plans) {
    const declare = recipe?.declare;
    if (declare?.line == null) continue;
    const lines = declarations.get(declare.file) ?? [];
    if (!lines.includes(declare.line)) declarations.set(declare.file, [...lines, declare.line]);
  }
  return declarations;
}

/**
 * The dependency files that will list the stack's tools, with who writes them: clonk itself
 * (`requirements-dev.txt`) or the install command (`package.json`, `pyproject.toml`, `go.mod`).
 * Only files that are missing at least one tool are returned.
 */
export function manifestFiles(
  plans: readonly ToolPlan[],
): { file: string; writtenByClonk: boolean }[] {
  const files = new Map<string, boolean>();
  for (const plan of plans) {
    const declare = plan.recipe?.declare;
    if (plan.declared || declare == null) continue;
    files.set(declare.file, writtenByClonk(plan) || (files.get(declare.file) ?? false));
  }
  return [...files].map(([file, byClonk]) => ({ file, writtenByClonk: byClonk }));
}

export interface InstallStep {
  command: string[];
  /** The tools this command installs; empty for a shared before/after command. */
  tools: string[];
}

/**
 * What is left to do after the files are written: the tools that are missing here, and the
 * commands that install them or record them in the project's dependency files. Lines clonk
 * writes itself count as declared, because they are written in the same step.
 */
export async function findMissing(
  plans: readonly ToolPlan[],
  cwd: string,
  exec: Exec = defaultExec,
): Promise<{ missing: ToolPlan[]; commands: InstallStep[] }> {
  // The checks spawn a process each, so they run side by side.
  const states = await Promise.all(
    plans.map(async (plan) => ({
      plan,
      absent: (await checkTool(plan.tool, cwd, exec)).state !== 'ok',
    })),
  );
  const missing = states.filter((s) => s.absent).map((s) => s.plan);
  const needed = states
    .filter((s) => s.absent || !(s.plan.declared || writtenByClonk(s.plan)))
    .map((s) => s.plan);
  // Tools that share a command (ruff and ruff-format) are installed once.
  const byCommand = new Map<string, InstallStep>();
  const add = (command: string[], tool?: string) => {
    const key = command.join('\0');
    const entry = byCommand.get(key) ?? { command, tools: [] };
    if (tool !== undefined && !entry.tools.includes(tool)) entry.tools.push(tool);
    byCommand.set(key, entry);
  };
  const after: string[][] = [];
  for (const { tool, recipe } of needed) {
    if (recipe?.run == null) continue;
    if (recipe.before !== null) add(recipe.before);
    add(recipe.run, tool.id);
    if (recipe.after !== null) after.push(recipe.after);
  }
  for (const command of after) add(command);
  return { missing, commands: [...byCommand.values()] };
}
