# Commands

Commands that ask questions need a terminal. Read-only commands work anywhere.

## Project

| Command                                | What it does                                                                             | Needs a terminal          |
| -------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------- |
| `clonk init`                           | Set up Claude Code in this project: preset, components, host files, toolchain            | yes                       |
| `clonk diff [path]`                    | Your edits and pending template changes as unified diffs                                 | no                        |
| `clonk doctor [--json] [--stack name]` | Project summary, file health, checks, toolchain and a next step; exit code 1 on problems | no                        |
| `clonk upgrade [--dry-run]`            | Three-way update of installed files; asks about conflicts                                | yes (not for `--dry-run`) |
| `clonk repair [--dry-run]`             | Rebuild lost install records, or restore tracked files deleted from disk                 | yes (not for `--dry-run`) |
| `clonk backup`                         | Snapshot everything clonk tracks into `.clonk/backups/`                                  | no                        |
| `clonk restore [id] [--list]`          | Go back to a backup; the current state is backed up first                                | yes (not for `--list`)    |
| `clonk delete`                         | Remove what clonk installed; your edits and the backups stay                             | yes                       |
| `clonk profile [set <name>]`           | Show or change the profile (`minimal`, `standard`, `strict`)                             | no                        |
| `clonk doctor [--stack name]`          | Which toolchain tools are installed, and how to install the rest                         | no                        |
| `clonk report`                         | Summary of the local tool-use log                                                        | no                        |
| `clonk info [component]`               | What a component does, when to use it, its trade-offs                                    | no                        |

## User level (`~/.claude`, or `$CLAUDE_CONFIG_DIR`)

`clonk user init` (terminal), `user doctor`, `user diff`, `user upgrade [--dry-run]`,
`user backup` and `user restore [id] [--list]`.

## clonk itself

| Command                              | What it does                                               |
| ------------------------------------ | ---------------------------------------------------------- |
| `clonk update [--check]`             | Install the latest release (installer-managed copies only) |
| `clonk completion <bash\|zsh\|fish>` | Print a shell completion script                            |

## Files clonk keeps

- `.clonk/manifest.json`: what was installed, with hashes (written atomically; the previous copy is
  in `.clonk/backups/manifest.previous.json`).
- `.clonk/base/`: copies of each file as installed, the base of the three-way merge.
- `.clonk/config.json`: preset, host, stack and profile.
- `.clonk/overrides.json` (yours, commit it): `{ "pinned": ["path", ...] }` keeps `upgrade` away
  from those paths.
- `.clonk/backups/`, `.clonk/observability/`: local, git-ignored.
