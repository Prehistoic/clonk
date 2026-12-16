import type { Command } from 'commander';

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
  return `# bash completion for clonk. Load it with: source <(clonk completion bash)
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
complete -F _clonk clonk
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
# zsh completion for clonk. Load it with: source <(clonk completion zsh)
_clonk() {
  if (( CURRENT == 2 )); then
    compadd -- ${top.join(' ')}
    return
  fi
  case "$words[2]" in
${cases}
  esac
}
compdef _clonk clonk
`;
}

function fish(root: Node, ids: string[]): string {
  const lines = ['# fish completion for clonk. Load it with: clonk completion fish | source'];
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
