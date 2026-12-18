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
| `clonk completion <bash\|zsh\|fish>` | Print a shell completion script, or `--install` it once    |
| `clonk --version`                    | Print the installed version                                |

## Shell completion

It completes command names, each command's flags, and component ids after `clonk info`. Other
arguments fall back to file completion, and without the completion Tab behaves as for any command.

Run this once for your shell, then open a new shell:

```sh
clonk completion <bash|zsh|fish> --install
```

It prints every change it makes. Add `--dry-run` to see them without changing anything. Running it
again changes nothing, except that it refreshes the script, so run it again after `clonk update`
(the saved script is generated from the installed version).

| Shell | Script written to                                                         | Startup file edited                    |
| ----- | ------------------------------------------------------------------------- | -------------------------------------- |
| bash  | `$XDG_DATA_HOME/clonk/completion.bash` (default `~/.local/share/clonk/`)  | `~/.bashrc`                            |
| zsh   | `$XDG_DATA_HOME/clonk/completion.zsh` (default `~/.local/share/clonk/`)   | `$ZDOTDIR/.zshrc` (default `~/.zshrc`) |
| fish  | `$XDG_CONFIG_HOME/fish/completions/clonk.fish` (default `~/.config/fish`) | none, fish loads that folder itself    |

The startup file gets one marked block, which you can delete to undo it:

```sh
# >>> clonk completion >>>
[ -f '/home/you/.local/share/clonk/completion.bash' ] && . '/home/you/.local/share/clonk/completion.bash'
# <<< clonk completion <<<
```

The zsh script runs `compinit` itself when your `~/.zshrc` has not, so the order of lines in it does
not matter. Check it in a new shell: `clonk d<Tab>` completes to `doctor`.

To do it by hand instead, `clonk completion <shell>` prints the script on standard output. Any other
shell name fails with `unknown shell`. Save it as `_clonk` in a directory of your zsh `fpath`, or
as `clonk.fish` in fish's completions folder, or `source` it from your startup file.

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
