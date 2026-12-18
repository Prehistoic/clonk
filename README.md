# clonk

A CLI that scaffolds and manages a complete [Claude Code](https://claude.com/claude-code)
workflow for your projects: agents, slash commands, skills, hooks, permissions, a status line,
per-language toolchains with security scanning, and collaboration files for GitHub and GitLab.

From 1.0, command names, flags and the files under `.clonk/` follow
[semantic versioning](https://semver.org/): breaking changes only in a new major version.

See [docs/commands.md](docs/commands.md) for every command.

## Requirements

- Linux
- Node.js 20 or newer

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/Prehistoic/clonk/main/install.sh | bash
```

The installer downloads the latest published release, verifies its SHA-256 checksum, and installs
it under `~/.local/share/clonk` with a `clonk` symlink in `~/.local/bin`. It needs no `sudo`, and it
checks for Node.js 20 or newer but never installs Node for you. Re-run it to upgrade.
Set `CLONK_VERSION=x.y.z` to install a specific version.

## Setting up a project

```sh
cd your-project
clonk init
```

`init` is interactive. It looks at your project (stack, git host, existing Claude Code files) and
asks for a preset, the git flow (feature to main, or feature to release to main), for `custom`
which components to keep, the git host and the stack, when it cannot detect them. It then shows a
review of every file it will create, merge or leave alone. Nothing is written until you confirm,
and Ctrl+C at any point writes nothing. Existing files are never overwritten silently: your
`CLAUDE.md`, `.gitignore` and `settings.json` keep everything you wrote and only get clonk's
additions, and a differing file asks whether to keep yours or replace it (yours is backed up).
If anything fails part-way, every change is rolled back.

`clonk init` needs a terminal and refuses to run in a pipe or script.

### Presets

| Preset    | Components | What it includes                                                                                                                                        |
| --------- | ---------: | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `minimal` |          4 | 3 core files (`CLAUDE.md`, permissions, `.gitignore`) and the `/review` command                                                                         |
| `default` |         24 | 3 core files, 4 agents, 6 commands, 3 skills, 5 hooks and 3 rules                                                                                       |
| `custom`  |  default + | Starts from `default`, then asks which agents, commands, skills, hooks, rules, MCP servers, CI workflows and repository files to keep (`a` selects all) |

Outside `minimal`, `init` also installs the rule for the git flow you chose (`rule/basic-gitflow` or
`rule/gitflow`), the toolchain for your stack, and the collaboration files for your host (GitHub or
GitLab) that you leave ticked. Every component is described in the
[component catalog](docs/components/README.md), with the presets it belongs to.

## Checking a project

These commands only read; they work without a terminal and change nothing.

```sh
clonk doctor        # project summary, file health, checks, toolchain and a next step
                    # exit code 1 on problems (--json for scripts)
```

## Upgrading a project

```sh
clonk upgrade --dry-run   # preview; works without a terminal
clonk upgrade             # review the plan, resolve conflicts, confirm
```

`upgrade` compares three versions of each file: what clonk installed, what is on disk, and what
the current templates say. Files you have not touched are updated; files only you changed are left
alone; changes on both sides are merged line by line (JSON files by key), and real conflicts ask
you to keep yours, take the new version, or write conflict markers. Everything is backed up first
in `.clonk/backups/` and rolled back if a step fails. List paths that must never be touched in
`.clonk/overrides.json`: `{ "pinned": [".claude/commands/review.md"] }`.

## Your user-level setup

`clonk user init` installs settings that apply to every project into `~/.claude` (or
`$CLAUDE_CONFIG_DIR`): safe permission defaults including secret-file deny rules, your working
preferences in `~/.claude/CLAUDE.md`, and the status line. `clonk user doctor`, `upgrade`,
`backup` and `restore` work like their project counterparts, with the same backups and three-way
merge. Your existing settings and CLAUDE.md text are kept.

## Guardrails

Before Claude commits, the `commit-gate` hook runs a secrets scan. A missing security tool warns
and does not block.

Secret files are protected in layers: `deny` rules in `.claude/settings.json`, the
`guard-sensitive` hook (also catches `cat .env` style shell commands and fails closed on malformed
input), `.gitignore` entries, and the secrets scan. `clonk doctor` warns when a pattern is missing
from `.gitignore`.

## Toolchains

Each supported stack (Python, TypeScript, Go, Rust) declares the tools its hooks and CI rely on in
`templates/stacks/<stack>/toolchain.yaml`: lint, format, type check, tests, a security scanner,
a dependency audit, and `betterleaks` for secrets. `clonk doctor` checks which are installed
(and recent enough) and prints the install command for the rest. clonk never installs system
tools for you.

## Backups, repair and removal

```sh
clonk backup           # snapshot everything clonk tracks
clonk restore --list   # list backups (no terminal needed)
clonk restore [id]     # go back to one; the current state is backed up first
clonk repair           # rebuild lost install records, or put back tracked files you deleted
clonk delete           # remove what clonk installed; your edits and the backups stay
```

`upgrade`, `delete` and `restore` always take a backup first. `repair` also backs up first when it restores deleted files, and never overwrites a file you changed.
When the install records are lost, it only records which components are still intact on disk and
changes none of your files.

## Browsing components

```sh
clonk info                  # list everything clonk can install
clonk info command/review   # what it does, when to use it, trade-offs, what it changes
```

The same pages are in the [component catalog](docs/components/README.md).

## Updating

```sh
clonk update          # install the latest release
clonk update --check  # only report whether one exists
```

When a newer release exists, clonk prints a one-line notice after a command. The lookup asks only
the GitHub releases API, is cached for 24 hours, never blocks or fails a command, and sends
nothing about you or your project. It is skipped when output is not a terminal, in CI, and when
turned off:

- `CLONK_NO_UPDATE_CHECK=1` in the environment, or
- `{ "updateCheck": false }` in `~/.config/clonk/config.json`.

`clonk update` only replaces copies installed by `install.sh`.

## Shell completion

```sh
source <(clonk completion bash)   # or zsh; fish: clonk completion fish | source
```

See [docs/commands.md](docs/commands.md#shell-completion) to make it permanent.

## Development

- [docs/development.md](docs/development.md): setup, scripts, project layout, conventions and how to
  add a component.
- [docs/publishing.md](docs/publishing.md): how releases are published.

## License

[MIT](LICENSE)
