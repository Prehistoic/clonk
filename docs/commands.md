# Commands

Run `clonk --help` for the list and `clonk <command> --help` for the options of one command. The help
groups them as your project, backups and repair, and this machine.

## Project

Run these from the root of your project.

| Command                                | What it does                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `clonk init`                           | Set up Claude Code in this project: preset, git flow, components, host files and the toolchain  |
| `clonk doctor [--json] [--stack name]` | Project summary, file health, checks, toolchain and a next step; exit code 1 on problems        |
| `clonk info [component]`               | List every component, or show what one does, when to use it, its trade-offs and what it changes |
| `clonk upgrade [--dry-run]`            | Three-way update of installed files; asks about conflicts, `--dry-run` only previews            |
| `clonk report`                         | Summary of the local tool-use log                                                               |
| `clonk backup`                         | Snapshot everything clonk tracks into `.clonk/backups/`                                         |
| `clonk restore [id] [--list]`          | Go back to a backup; the current state is backed up first; `--list` shows the backups           |
| `clonk repair [--dry-run]`             | Rebuild lost install records, or restore tracked files deleted from disk                        |
| `clonk delete`                         | Remove what clonk installed; your edits and the backups stay                                    |

`init` asks, in order: the preset (`minimal`, `default` or `custom`), the git flow (feature to
main, the default, or feature to release to main), for `custom` which groups of components to
install (`a` selects all), the git host, and the stack. It shows every file it will create, merge
or leave alone, and writes nothing until you confirm. When it is done, it offers to install the
stack's missing tools (default yes); a failed install never undoes the setup.

## User level

These work on `~/.claude`, or `$CLAUDE_CONFIG_DIR` when it is set.

| Command                            | What it does                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `clonk user init`                  | Install permissions, working preferences and the status line for every project |
| `clonk user permissions [level]`   | Show or switch the permission level (relaxed, standard, strict)                |
| `clonk user doctor [--json]`       | Check the user-level setup, including the permission level                     |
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
- `backups/`: a timestamped snapshot before `init`, `upgrade`, `restore`, `delete` and `backup`. Local and
  git-ignored.
- `observability/`: the local tool-use log that `clonk report` reads, written by the `hook/observe`
  component. Local and git-ignored.

Commit `manifest.json`, `base/`, `config.json` and `overrides.json` so the whole team can upgrade
cleanly.
