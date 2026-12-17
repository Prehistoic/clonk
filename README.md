# clonk

A CLI that scaffolds and manages a complete [Claude Code](https://claude.com/claude-code)
workflow for your projects: agents, slash commands, skills, hooks, permissions, a status line,
per-language toolchains with security scanning, and collaboration files for GitHub and GitLab.

> Linux only; Claude Code only. From 1.0, command names, flags and the files under `.clonk/`
> follow [semantic versioning](https://semver.org/): breaking changes only in a new major version.

See [docs/commands.md](docs/commands.md) for every command and [docs/gitflow.md](docs/gitflow.md)
for the branch and release process.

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

`init` is interactive. It looks at your project (stack, git host, existing Claude Code files),
asks for a preset (`minimal`, `default` or `full`) and which components to install, then shows a
review of every file it will create, merge or leave alone. Nothing is written until you confirm,
and Ctrl+C at any point writes nothing. Existing files are never overwritten silently: your
`CLAUDE.md`, `.gitignore` and `settings.json` keep everything you wrote and only get clonk's
additions, and a differing file asks whether to keep yours or replace it (yours is backed up).
If anything fails part-way, every change is rolled back.

`clonk init` needs a terminal and refuses to run in a pipe or script.

## Checking a project

These commands only read; they work without a terminal and change nothing.

```sh
clonk status        # preset, profile, stack, file health and a suggested next step
clonk diff [path]   # your edits and pending template changes, as unified diffs
clonk doctor        # health checks; exit code 1 on problems (--json for scripts)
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
preferences in `~/.claude/CLAUDE.md`, and the status line. `clonk user doctor`, `diff`, `upgrade`,
`backup` and `restore` work like their project counterparts, with the same backups and three-way
merge. Your existing settings and CLAUDE.md text are kept.

## Profiles and guardrails

`clonk profile` shows the active profile; `clonk profile set <minimal|standard|strict>` changes it.
Hooks read the profile when they run, so the change applies at once and rewrites no files.

| Profile  | Before Claude commits                           | A missing security tool |
| -------- | ----------------------------------------------- | ----------------------- |
| minimal  | nothing                                         | warns                   |
| standard | secrets scan                                    | warns                   |
| strict   | secrets scan, static analysis, dependency audit | blocks                  |

Secret files are protected in layers: `deny` rules in `.claude/settings.json`, the
`guard-sensitive` hook (also catches `cat .env` style shell commands and fails closed on malformed
input), `.gitignore` entries, and the secrets scan. `clonk doctor` warns when a pattern is missing
from `.gitignore`.

## Toolchains

Each supported stack (Python, TypeScript, Go, Rust) declares the tools its hooks and CI rely on in
`templates/stacks/<stack>/toolchain.yaml`: lint, format, type check, tests, a security scanner,
a dependency audit, and `betterleaks` for secrets. `clonk tools` checks which are installed
(and recent enough) and prints the install command for the rest; `clonk doctor` reports the same.
clonk never installs system tools for you.

```sh
clonk tools                 # this project's stack
clonk tools --stack go
```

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

The same pages are in [docs/components](docs/components/README.md).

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

## Development

```sh
npm ci
npm run check   # lint, type check, format check, tests
npm run docs    # regenerate docs/components from the templates
npm run test:e2e  # drive the built CLI in a pseudo-terminal (needs python3)
npm run build
node dist/cli.js --version
```

## Git flow

Work happens on `feature/*` branches, which merge into a `release/<version>` branch.
Only `release/<version>` branches merge into `main`, and a merge to `main` creates the release.
Commits follow [Conventional Commits](https://www.conventionalcommits.org/).

## License

[MIT](LICENSE)
