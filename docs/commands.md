# Commands

Run `clonk --help` for the list and `clonk <command> --help` for the options of one command. The help
groups them as your project, backups and repair, and this machine.

## Project

Run these from the root of your project.

| Command                                         | What it does                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `clonk init`                                    | Set up Claude Code in this project: preset, git flow, components, host files and the toolchain  |
| `clonk add [component...]`                      | Add components to the project; asks which when none is given, offers what they need             |
| `clonk remove [component...] [--all] [--force]` | Remove components, or everything with `--all`; your edits and the backups stay                  |
| `clonk doctor [--json] [--stack name]`          | Project summary, file health, checks, toolchain and a next step; exit code 1 on problems        |
| `clonk info [component]`                        | List every component, or show what one does, when to use it, its trade-offs and what it changes |
| `clonk upgrade [--dry-run]`                     | Three-way update of installed files; asks about conflicts, `--dry-run` only previews            |
| `clonk report`                                  | Summary of the local tool-use log                                                               |
| `clonk backup`                                  | Snapshot everything clonk tracks into `.clonk/backups/`                                         |
| `clonk restore [id] [--list]`                   | Go back to a backup; the current state is backed up first; `--list` shows the backups           |
| `clonk repair [--dry-run]`                      | Rebuild lost install records, or restore tracked files deleted from disk                        |

`init` asks, in order: the preset (`minimal`, `default` or `custom`), the git flow (feature to
main, the default, or feature to release to main), for `custom` which groups of components to
install (`a` selects all), the git host, and the stack. It shows every file it will create, merge
or leave alone, and writes nothing until you confirm. When it is done, it offers to install the
stack's missing tools (default yes); a failed install never undoes the setup.

### Adding and removing components

`clonk add rule/security` (several ids are allowed) plans and shows the same review as `init`, asks,
then writes and records the files, so `upgrade`, `doctor` and `repair` treat them like any other.
Components they need (a stack needs `hook/run-tool`) are offered with them. With no id it asks
which to add, listing what is not installed, grouped by kind (`a` selects all in a group). It
refuses components that exclude an installed one (the two Renovate files, the two git flow rules).
The git flow is fixed when you run `init`, so the other flow's rule and Renovate file are refused
too, and a project has one stack: adding a stack sets it in `.clonk/config.json`.

`clonk remove command/review` deletes the component's files you have not changed (changed files
stay and are no longer tracked), takes its entries out of `.claude/settings.json`, `.mcp.json` and
the managed sections of `CLAUDE.md` and `.gitignore`, and backs up first. An entry you wrote
yourself with exactly the same value as one clonk added cannot be told apart and is removed too;
restore the backup to get it back. Removing a stack clears it in `.clonk/config.json`. A component
that another installed one needs (`hook/run-tool` while a stack is installed) is refused unless you
pass `--force`. With no id it asks which component to remove and offers `all`; `clonk remove --all`
removes everything clonk installed, keeping your edits and the backups. It replaces `clonk delete`.

## User level

These work on `~/.claude`, or `$CLAUDE_CONFIG_DIR` when it is set.

| Command                            | What it does                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `clonk user init`                  | Install permissions, working preferences and the status line for every project |
| `clonk user doctor [--json]`       | Check the user-level setup                                                     |
| `clonk user upgrade [--dry-run]`   | Bring the user-level setup up to date, with the same three-way merge           |
| `clonk user backup`                | Snapshot the user-level files clonk manages                                    |
| `clonk user restore [id] [--list]` | Go back to an earlier user-level backup                                        |

## clonk itself

| Command                              | What it does                                               |
| ------------------------------------ | ---------------------------------------------------------- |
| `clonk update [--check]`             | Install the latest release (installer-managed copies only) |
| `clonk completion <bash\|zsh\|fish>` | Print a shell completion script                            |
| `clonk --version`                    | Print the installed version                                |

## Shell completion

`clonk completion <shell>` prints a completion script on standard output. It completes command
names, each command's flags, and component ids after `clonk info`. Any other shell name fails with
`unknown shell`. The script is generated from the installed version, so regenerate it after
`clonk update` when you save it to a file.

### bash

For the current session:

```sh
source <(clonk completion bash)
```

To keep it, add that line to `~/.bashrc`, or save the script where the `bash-completion` package
looks for user completions:

```sh
mkdir -p ~/.local/share/bash-completion/completions
clonk completion bash > ~/.local/share/bash-completion/completions/clonk
```

Open a new shell, then check it: `complete -p clonk` prints `complete -F _clonk clonk`, and
`clonk d<Tab>` completes to `doctor`.

### zsh

Save the script as `_clonk` in a directory on your `fpath`, before `compinit` runs in `~/.zshrc`:

```sh
mkdir -p ~/.zfunc
clonk completion zsh > ~/.zfunc/_clonk
```

```sh
# in ~/.zshrc
fpath=(~/.zfunc $fpath)
autoload -Uz compinit && compinit
```

Or, for a quick start without a file, put `source <(clonk completion zsh)` in `~/.zshrc` after
`compinit`. Open a new shell (or run `rm -f ~/.zcompdump*; exec zsh` if a stale cache hides it),
then check it: `whence -w _clonk` should report a function, and `clonk d<Tab>` completes to
`doctor`.

### fish

Save the script in fish's user completions directory, which fish loads on demand:

```sh
mkdir -p ~/.config/fish/completions
clonk completion fish > ~/.config/fish/completions/clonk.fish
```

For the current session only: `clonk completion fish | source`. Check it with
`complete -c clonk`, which lists the registered completions, or type `clonk d<Tab>`.

## Files clonk keeps

In your project, under `.clonk/`:

- `manifest.json`: what was installed, with hashes (written atomically; the previous copy is in
  `backups/manifest.previous.json`).
- `base/`: copies of each file as installed, the base of the three-way merge.
- `config.json`: the preset, git host (`scm`), stack and git flow (`main` or `release`).
- `overrides.json` (yours, commit it): `{ "pinned": ["path", ...] }` keeps `upgrade` away from
  those paths. clonk never creates it.
- `backups/`: a timestamped snapshot before `init`, `upgrade`, `restore`, `add`, `remove` and `backup`. Local and
  git-ignored.
- `observability/`: the local tool-use log that `clonk report` reads, written by the `hook/observe`
  component. Local and git-ignored.

Commit `manifest.json`, `base/`, `config.json` and `overrides.json` so the whole team can upgrade
cleanly.
