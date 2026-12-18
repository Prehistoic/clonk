# clonk

A CLI that scaffolds and manages a complete [Claude Code](https://claude.com/claude-code)
workflow for your projects: agents, slash commands, skills, hooks, permissions, a status line,
per-language toolchains with security scanning, and collaboration files for GitHub and GitLab.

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

`clonk init` needs a terminal and refuses to run in a pipe or script.

### Presets

| Preset    | Components | What it includes                                                                                                                                        |
| --------- | ---------: | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `minimal` |          4 | 3 core files (`CLAUDE.md`, permissions, `.gitignore`) and the `/review` command                                                                         |
| `default` |         24 | 3 core files, 4 agents, 6 commands, 3 skills, 5 hooks and 3 rules                                                                                       |
| `custom`  |  default + | Starts from `default`, then asks which agents, commands, skills, hooks, rules, MCP servers, CI workflows and repository files to keep (`a` selects all) |

See the [component catalog](docs/components/README.md) for details.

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
(and recent enough) and shows how to install the rest. At the end of `clonk init`, clonk offers to
run the install commands for the missing tools that have one (for example `uv add --dev ruff` or
`go install …`). `betterleaks` is downloaded from its pinned release into `~/.local/bin` after its
SHA-256 checksum is verified; other system tools, such as `go` or `cargo`, are never installed for you.

### Sharing the tools with your team

`init` records every tool of the stack in the project's own dependency files, whether or not it is
installed on your machine, so a teammate who clones the repository gets them with the usual install
step:

| Stack      | Recorded in                                                     | A teammate runs                                     |
| ---------- | --------------------------------------------------------------- | --------------------------------------------------- |
| TypeScript | `devDependencies` in `package.json`                             | `npm install`                                       |
| Python     | `pyproject.toml` (uv or Poetry) or `requirements-dev.txt` (pip) | `uv sync`, `poetry install` or `pip install -r ...` |
| Go         | `tool` directives in `go.mod` (Go 1.24 or newer)                | `go install tool`                                   |
| Rust       | `rust-toolchain.toml` lists clippy and rustfmt                  | nothing, `rustup` installs them                     |

### Python package manager

When `init` detects the stack it asks nothing and detects the manager: `uv.lock` means uv,
`poetry.lock` or a `[tool.poetry]` table means Poetry, only `requirements*.txt` files means pip, and
anything else uv. When you choose the stack yourself, `init` asks:

| Choice                          | Install command                                 | Tools recorded in      |
| ------------------------------- | ----------------------------------------------- | ---------------------- |
| uv + `pyproject.toml` (default) | `uv add --dev <tool>`                           | `[dependency-groups]`  |
| pip + `requirements-dev.txt`    | `.venv/bin/pip install -r requirements-dev.txt` | `requirements-dev.txt` |
| poetry + `pyproject.toml`       | `poetry add --group dev <tool>`                 | Poetry's `dev` group   |

The choice is stored as `packageManager` in `.clonk/config.json`. `clonk doctor`, the `run-tool`
hook and the GitHub and GitLab CI templates follow it. A `pyproject.toml` without a `[project]`
table cannot take `uv add`, so a uv project like that uses pip and `requirements-dev.txt`.

`cargo-audit` and `betterleaks` are not recorded anywhere, so each person installs them
(`clonk doctor` shows how), and CI installs them in its own workflow. `go get -tool` adds the tools'
own dependencies to `go.mod` as indirect requirements, which is how Go tracks tool versions.

## Adding and removing components

```sh
clonk add rule/security      # add components after init (asks which when none is given)
clonk remove rule/security   # remove one; asks which when none is given
clonk remove --all           # remove everything clonk installed; your edits and the backups stay
```

`add` shows the same review as `init` and also offers what a component needs; `remove` refuses to
remove a component another one needs unless you pass `--force`. The git flow chosen at `init`
stays fixed. This replaces `clonk delete`.

## Backups and repair

```sh
clonk backup           # snapshot everything clonk tracks
clonk restore --list   # list backups (no terminal needed)
clonk restore [id]     # go back to one; the current state is backed up first
clonk repair           # rebuild lost install records, or put back tracked files you deleted
```

`upgrade`, `add`, `remove` and `restore` always take a backup first. `repair` also backs up first when it restores deleted files, and never overwrites a file you changed.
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
clonk completion bash --install   # or zsh, or fish; run it once, then open a new shell
```

See [docs/commands.md](docs/commands.md#shell-completion) for what it changes.

## Development

- [docs/permissions.md](docs/permissions.md): the relaxed, standard and strict user permission levels,
  and what each allows, asks about and denies.
- [docs/development.md](docs/development.md): setup, scripts, project layout, conventions and how to
  add a component.
- [docs/publishing.md](docs/publishing.md): how releases are published.

## License

[MIT](LICENSE)
