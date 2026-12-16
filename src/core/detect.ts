import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScmHost } from './config.js';

export const STACKS = ['python', 'typescript', 'go', 'rust'] as const;
export type Stack = (typeof STACKS)[number];

export interface Detection {
  /** Every stack whose marker files were found, most likely first. */
  stacks: Stack[];
  /** Host guessed from the `origin` remote, or null when there is no remote or it is unknown. */
  scm: Exclude<ScmHost, 'none'> | null;
  isGitRepo: boolean;
  branch: string | null;
  hasClaudeDir: boolean;
  hasClaudeMd: boolean;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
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

const STACK_MARKERS: [Stack, string[]][] = [
  ['python', ['pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt']],
  ['typescript', ['tsconfig.json', 'package.json']],
  ['go', ['go.mod']],
  ['rust', ['Cargo.toml']],
];

/** Classifies a remote URL by its host name only, never by what the path happens to contain. */
export function scmFromRemoteUrl(url: string): Detection['scm'] {
  // Handles https://host/..., ssh://git@host/..., and scp-style git@host:owner/repo.git
  const match = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)[/:]/i.exec(url.trim());
  const host = match?.[1]?.toLowerCase();
  if (host === undefined) return null;
  if (host === 'github.com' || host.endsWith('.github.com')) return 'github';
  if (host === 'gitlab.com' || host.startsWith('gitlab.') || host.endsWith('.gitlab.com')) {
    return 'gitlab';
  }
  return null;
}

/** Reads the origin URL from .git/config without running git. */
function originUrl(gitConfig: string): string | null {
  const section = /\[remote "origin"\]([^[]*)/.exec(gitConfig);
  const url = /^\s*url\s*=\s*(.+)$/m.exec(section?.[1] ?? '');
  return url?.[1]?.trim() ?? null;
}

/**
 * Looks at a project without running anything: marker files for the stack, `.git/config` for the
 * host, `.git/HEAD` for the branch. Worktrees and submodules, where `.git` is a file, are
 * reported as git repositories without a host or branch.
 */
export async function detectProject(root: string): Promise<Detection> {
  const stacks: Stack[] = [];
  for (const [stack, markers] of STACK_MARKERS) {
    for (const marker of markers) {
      if (await exists(join(root, marker))) {
        stacks.push(stack);
        break;
      }
    }
  }

  const gitDir = join(root, '.git');
  const isGitRepo = await exists(gitDir);
  let scm: Detection['scm'] = null;
  let branch: string | null = null;
  if (isGitRepo) {
    const config = await readIfExists(join(gitDir, 'config')).catch(() => null);
    const url = config === null ? null : originUrl(config);
    scm = url === null ? null : scmFromRemoteUrl(url);
    const head = await readIfExists(join(gitDir, 'HEAD')).catch(() => null);
    branch = /^ref: refs\/heads\/(.+)$/m.exec(head ?? '')?.[1]?.trim() ?? null;
  }

  return {
    stacks,
    scm,
    isGitRepo,
    branch,
    hasClaudeDir: await exists(join(root, '.claude')),
    hasClaudeMd: await exists(join(root, 'CLAUDE.md')),
  };
}
