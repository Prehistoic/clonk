import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Command } from 'commander';
import type { Env } from '../core/paths.js';

export const SHELLS = ['bash', 'zsh', 'fish'] as const;
export type Shell = (typeof SHELLS)[number];

interface Node {
  name: string;
  options: string[];
  children: Node[];
}

function walk(command: Command): Node {
  return {
    name: command.name(),
    options: command.options.flatMap((o) => (o.long === undefined ? [] : [o.long])),
    children: command.commands.map(walk),
  };
}

/** Completion script for a shell, built from the real command tree so it cannot drift from it. */
export function renderCompletion(shell: Shell, program: Command, componentIds: string[]): string {
  const root = walk(program);
  const top = root.children.map((c) => c.name);
  if (shell === 'bash') return bash(root, top, componentIds);
  if (shell === 'zsh') return zsh(root, top, componentIds);
  return fish(root, componentIds);
}

function bash(root: Node, top: string[], ids: string[]): string {
  const cases = root.children
    .map((c) => {
      const words =
        c.name === 'info'
          ? ids
          : [...c.options, ...c.children.flatMap((s) => [s.name, ...s.options])];
      return `    ${c.name}) COMPREPLY=( $(compgen -W "${words.join(' ')}" -- "$cur") ) ;;`;
    })
    .join('\n');
  return `# bash completion for clonk. Install it once with: clonk completion bash --install
_clonk() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  if [ "$COMP_CWORD" -eq 1 ]; then
    COMPREPLY=( $(compgen -W "${top.join(' ')}" -- "$cur") )
    return
  fi
  case "\${COMP_WORDS[1]}" in
${cases}
  esac
}
complete -o default -F _clonk clonk
`;
}

function zsh(root: Node, top: string[], ids: string[]): string {
  const cases = root.children
    .map((c) => {
      const words =
        c.name === 'info'
          ? ids
          : [...c.options, ...c.children.flatMap((s) => [s.name, ...s.options])];
      return `    ${c.name}) compadd -- ${words.join(' ')} ;;`;
    })
    .join('\n');
  return `#compdef clonk
# zsh completion for clonk. Install it once with: clonk completion zsh --install
_clonk() {
  if (( CURRENT == 2 )); then
    compadd -- ${top.join(' ')}
    return
  fi
  case "$words[2]" in
${cases}
    *) _files ;;
  esac
}
if [[ "$funcstack[1]" == _clonk ]]; then
  _clonk "$@"
else
  (( $+functions[compdef] )) || { autoload -Uz compinit && compinit; }
  compdef _clonk clonk
fi
`;
}

function fish(root: Node, ids: string[]): string {
  const lines = [
    '# fish completion for clonk. Install it once with: clonk completion fish --install',
  ];
  for (const c of root.children) {
    lines.push(`complete -c clonk -n '__fish_use_subcommand' -a ${c.name}`);
    for (const o of c.options) {
      lines.push(`complete -c clonk -n '__fish_seen_subcommand_from ${c.name}' -l ${o.slice(2)}`);
    }
    for (const s of c.children) {
      lines.push(`complete -c clonk -n '__fish_seen_subcommand_from ${c.name}' -a ${s.name}`);
    }
  }
  lines.push(`complete -c clonk -n '__fish_seen_subcommand_from info' -a '${ids.join(' ')}'`);
  return `${lines.join('\n')}\n`;
}

const BLOCK_START = '# >>> clonk completion >>>';
const BLOCK_END = '# <<< clonk completion <<<';

function quote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface InstallPlan {
  /** The completion script file clonk owns and rewrites on every install. */
  scriptPath: string;
  /** The shell startup file that gets a marked block loading it; undefined when none is needed. */
  rcPath?: string;
  /** The exact block added to (or refreshed in) the startup file. */
  block?: string;
}

/** Where the persistent completion goes. fish autoloads its completions directory, so it needs no rc edit. */
export function planInstall(shell: Shell, home: string, env: Env): InstallPlan {
  if (shell === 'fish') {
    const config = env.XDG_CONFIG_HOME ?? join(home, '.config');
    return { scriptPath: join(config, 'fish', 'completions', 'clonk.fish') };
  }
  const data = env.XDG_DATA_HOME ?? join(home, '.local', 'share');
  const scriptPath = join(data, 'clonk', `completion.${shell}`);
  const load =
    shell === 'bash'
      ? `[ -f ${quote(scriptPath)} ] && . ${quote(scriptPath)}`
      : `[[ -f ${quote(scriptPath)} ]] && source ${quote(scriptPath)}`;
  return {
    scriptPath,
    rcPath: shell === 'bash' ? join(home, '.bashrc') : join(env.ZDOTDIR ?? home, '.zshrc'),
    block: `${BLOCK_START}\n${load}\n${BLOCK_END}\n`,
  };
}

/** Writes the script and the rc block (unless dryRun) and returns one line per change, or per no-op. */
export function installCompletion(plan: InstallPlan, script: string, dryRun: boolean): string[] {
  const lines: string[] = [];
  const verb = (done: string, would: string): string => (dryRun ? would : done);
  const current = existsSync(plan.scriptPath) ? readFileSync(plan.scriptPath, 'utf8') : undefined;
  if (current === script) {
    lines.push(`${plan.scriptPath} is already up to date`);
  } else {
    if (!dryRun) {
      mkdirSync(dirname(plan.scriptPath), { recursive: true });
      writeFileSync(plan.scriptPath, script);
    }
    lines.push(`${verb('wrote', 'would write')} ${plan.scriptPath}`);
  }
  if (plan.rcPath === undefined || plan.block === undefined) return lines;

  const rc = existsSync(plan.rcPath) ? readFileSync(plan.rcPath, 'utf8') : '';
  const start = rc.indexOf(BLOCK_START);
  const end = rc.indexOf(BLOCK_END);
  let next: string;
  if (start !== -1 && end > start) {
    next = rc.slice(0, start) + plan.block + rc.slice(end + BLOCK_END.length).replace(/^\n/, '');
  } else {
    next = `${rc}${rc === '' || rc.endsWith('\n') ? '' : '\n'}${rc === '' ? '' : '\n'}${plan.block}`;
  }
  if (next === rc) {
    lines.push(`${plan.rcPath} already loads it`);
  } else {
    if (!dryRun) {
      mkdirSync(dirname(plan.rcPath), { recursive: true });
      writeFileSync(plan.rcPath, next);
    }
    lines.push(
      `${verb('added', 'would add')} to ${plan.rcPath}:\n${plan.block.replace(/^/gm, '  ').trimEnd()}`,
    );
  }
  return lines;
}

/**
 * True when clonk was started by a completion file written for another tool family: Click and Typer
 * stubs run `eval $(env _CLONK_COMPLETE=... clonk)`, so the help text would be run as shell code
 * (and shown) on every Tab.
 */
export function isForeignCompletionRequest(env: Env): boolean {
  return env['_CLONK_COMPLETE'] !== undefined;
}

/** Completion files for clonk that did not come from `clonk completion`, and could be loaded instead. */
export function foreignCompletions(shell: Shell, home: string, env: Env): string[] {
  const data = env.XDG_DATA_HOME ?? join(home, '.local', 'share');
  const candidates =
    shell === 'zsh'
      ? [
          join(home, '.zfunc', '_clonk'),
          join(home, '.zsh', 'completions', '_clonk'),
          join(home, '.oh-my-zsh', 'completions', '_clonk'),
          join(data, 'zsh', 'site-functions', '_clonk'),
          '/usr/local/share/zsh/site-functions/_clonk',
          '/usr/share/zsh/site-functions/_clonk',
        ]
      : shell === 'bash'
        ? [
            join(data, 'bash-completion', 'completions', 'clonk'),
            '/etc/bash_completion.d/clonk',
            '/usr/share/bash-completion/completions/clonk',
          ]
        : [];
  return candidates.filter(
    (file) => existsSync(file) && !readFileSync(file, 'utf8').includes('completion for clonk.'),
  );
}
