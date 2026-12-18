# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-12-18

This release removes `clonk delete` and the standard permission level. Both are breaking changes,
shipped in a minor version on purpose; see Removed.

### Added

- `clonk add [component...]` and `clonk remove [component...] [--all] [--force]` add or remove single
  components after `init`. They show the same review as `init`, take a backup first, and refuse
  components that need or exclude each other (`--force` overrides a dependency check on remove).
  Without an argument they offer a list.
- `clonk init` asks which Python package manager to use when you pick the stack by hand: uv with
  `pyproject.toml` (default), pip with `requirements-dev.txt`, or poetry with `pyproject.toml`. A
  detected stack asks nothing and detects the manager. It is stored as `packageManager` in
  `.clonk/config.json`, and tool installs, `clonk doctor`, the `run-tool` hook and the GitHub and
  GitLab CI templates follow it.
- User permissions now come in two levels, picked in `clonk user init` or switched with
  `clonk user permissions [level]`; `clonk user doctor` shows the current one. `relaxed` sets
  Claude Code's default mode to auto, asks before `sudo` and before merging a pull or merge
  request, and denies force pushes and secret files. `relaxed` is preselected. `strict` keeps the default mode, asks before
  push, reset, clean, web fetches and merges, and denies `rm -rf` and `sudo`. Each level also tells
  the auto mode classifier what to allow and refuse (`autoMode`). See `docs/permissions.md`.
- `clonk completion <shell> --install [--dry-run]` writes the completion script under
  `~/.local/share/clonk` and adds one block to your shell startup file; fish gets a completions file.
- The `code-simplifier` agent now reviews a finished feature for reuse, simplification, efficiency
  and altitude, and accepts a base branch. Both git flow rules, the pull and merge request
  templates, `/end` and the `release` skill mention it.

### Changed

- Shell completion registers reliably: the bash script falls back to default completion, and the zsh
  script runs `compinit` itself when needed.
- The `requirements-dev.txt` file is planned and written inside the install transaction, so a failed
  write rolls everything back. Each tool resolves to one install recipe per package manager
  (`installers` in a stack's `toolchain.yaml`), and the declared names are read per manifest kind
  (`ruff-lsp` no longer counts as `ruff`).
- Python projects without a package manager preference use pip with `python3 -m venv .venv` instead of
  `uv venv` and `uv pip`.

### Fixed

- Tab no longer prints the help when a stale Click or Typer style completion file for clonk is
  installed (for example `~/.zfunc/_clonk` running `_CLONK_COMPLETE=complete_zsh clonk`): clonk now
  answers such a request with nothing. `clonk completion <shell> --install` also names any other
  completion file for clonk it finds.
- `clonk user init` no longer crashes when the Claude config folder does not exist yet.

### Removed

- `clonk delete`. Use `clonk remove --all`, which behaves the same. The backup label changed from
  `delete` to `remove all`.
- The standard permission level (`user/permissions`). An install from 1.1.0 keeps working; `clonk
user doctor` warns, and `clonk user permissions relaxed|strict` replaces the old rules.

## [1.1.0] - 2026-12-18

This release removes several commands and the profile concept. That is a breaking change under the
1.0 stability promise, shipped in a minor version on purpose; see Removed.

### Added

- Presets are now `minimal`, `default` and `custom`. Only `custom` asks which components to install,
  in up to three grouped questions (extensions, automation, project files); `a` selects all.
- `clonk init` asks for the git flow in every preset: feature to main (the default) or feature to
  release to main. The choice is stored as `gitFlow` in `.clonk/config.json`. New `rule/basic-gitflow`
  for the first flow, the existing `rule/gitflow` for the second, and an optional
  `ci/github-branch-policy` check for the release flow. `clonk doctor` shows the flow.
- Hooks: `guard-bash` (blocks destructive commands, forced pushes, skipped hooks, and commits or
  pushes to protected branches, which depend on the git flow), `prompt-secret-scan` (blocks a prompt
  that contains a secret, and fails open) and `session-context` (branch, changes and recent commits
  at session start). All three are in the default preset.
- Each stack installs a starting configuration for its tools: `eslint.config.js` (with
  `eslint-plugin-security`), `.prettierrc.json`, `.prettierignore` and `tsconfig.json` for TypeScript;
  `ruff.toml` and `mypy.ini` for Python; `.golangci.yml` for Go; `rustfmt.toml` and `clippy.toml`
  for Rust. A file you already have is kept unless you choose to replace it. The TypeScript
  toolchain gains `typescript-eslint`, and `eslint` is installed with `@eslint/js`, which the
  config imports.
- MCP servers `sequential-thinking` and `playwright`, pinned to exact versions and opt-in.
- Skills `tdd`, `debug` and `refactor` (default preset), and `release`, `docs-writer` and
  `create-issue` (custom). The `release` skill follows the project's git flow.
- Agents `security-auditor` (read-only) and `test-writer`, in the custom preset.
- Rules `security` and `testing` (default preset), and a short always-loaded rule for each stack
  (Go, Python, Rust and TypeScript), installed with the stack.
- Opt-in `repo-file/adr` for architecture decision records (Nygard format), and Renovate
  configuration: `repo-file/renovate` for the feature to main flow and `repo-file/renovate-release`
  for the release flow, which only targets release branches.
- User components `privacy`, `attribution`, `voice` and `rtk`. The `rtk` component only adds its
  hook and is not preselected. Components can declare `requiredCommands`, which `clonk doctor` checks
  in the user scope, and `exclusiveWith` for components that share a file.
- `docs/development.md`, with a step-by-step guide to adding a component, and shell completion set-up
  for bash, zsh and fish in `docs/commands.md`.

### Changed

- `clonk doctor` now covers what `clonk status` and `clonk tools` did: a project summary, file
  health with the command that fixes each problem, the checks, the stack's toolchain (a missing
  or outdated required tool is a problem and exits with 1, an optional one only warns; install
  commands are shown in one box per tool) and a next step. It takes `--stack` and a richer
  `--json` report (`ok`, `version`, `project`, `files`, `checks`, `toolchain`, `next`).
- `clonk repair` also restores tracked files that were deleted, after a backup. It never overwrites a
  file you changed.
- `clonk init` records every tool of the stack in the project's own dependency files, whether or
  not it is installed here, so a teammate gets them with the usual install step: `package.json`
  for TypeScript, `pyproject.toml` or `requirements-dev.txt` for Python, `tool` directives in
  `go.mod` for Go, and a `rust-toolchain.toml` for clippy and rustfmt. The files clonk can write
  itself (`requirements-dev.txt`, the config files) are written with the rest. The review lists the
  manifest for every stack (`package.json`, `pyproject.toml`, `requirements-dev.txt`, `go.mod`,
  `rust-toolchain.toml`), marking the ones the install step fills in.
  Then `init` checks which tools are missing or not yet recorded and asks once, default yes, to run
  the commands (`uv add --dev`, `npm install --save-dev`, `go get -tool`, and so on). It also
  downloads `betterleaks` from its pinned release into `~/.local/bin` after checking its SHA-256.
  In a Python project that is not a uv project (no `[project]` table in `pyproject.toml`), tools go
  into a `.venv` with `uv pip install -r requirements-dev.txt`. A failed install never undoes the
  setup. Tools in the project's `.venv`, Go's and Cargo's bin directories and `~/.local/bin` are
  found by `clonk doctor` and the `run-tool` hook even when they are not on the PATH.
- `clonk init`: a detected stack and host are used silently; with no stack detected it asks, with
  Skip as the last option (Skip drops the toolchain). The host question offers GitHub (the default),
  GitLab and Skip.
- `clonk info` output is easier to read: labelled sections, wrapped text and marks, plain when not
  a terminal or when `NO_COLOR` is set. A component's presets read "Included in: …".
- Each component page in the catalog lists its presets in a table, and the catalog index no longer
  has a Notes column.
- The status line is a single row: repository and branch, model, a labelled context bar (whole cells, no gaps), cost, lines
  changed, and 5-hour and weekly usage. It needs `jq`.
- `clonk --help` groups the commands (your project, backups and repair, this machine) with the
  most used first.
- The component catalog page and the README are restyled, and the README has a presets table.
- `/start` no longer runs its own git status, because `session-context` provides it, and
  `rule/repo-hygiene` points at the new security and testing rules.
- CI templates run on pushes to `main` and `release/**`; GitLab CI now runs only for merge requests
  and pushes to those branches instead of every push.
- Generated stack docs and the stack sections of CLAUDE.md point at `clonk doctor`.

### Fixed

- `clonk doctor` no longer warns that `.gitignore` lacks `*.key` on a fresh install: the managed
  section now ignores `*.key`, `*.p12` and `*.pfx`, and the check understands equivalent patterns.

### Removed

- `clonk status` and `clonk tools`; use `clonk doctor`. The `help` command too: use `--help`.
- `clonk profile`, and the profile concept with it: the `profile` field in `.clonk/config.json`
  (an older config that still has it is read and the field ignored), the `CLONK_PROFILE`
  environment variable, and the strict and minimal behaviours. The commit gate always runs the
  secrets scan, and a missing security tool always warns instead of blocking. The status line no
  longer shows a profile, and the GitHub and GitLab CI templates no longer set `CLONK_PROFILE`.
- `clonk diff` and `clonk user diff`. Use `clonk upgrade --dry-run` to see what would change.
- The preset `full`, replaced by `custom`, and the "read about a component" question in `init`.
- `docs/gitflow.md`.

## [1.0.1] - 2026-12-16

### Changed

- The release workflow stages the npm package (`npm stage publish`) instead of publishing it, so a
  person approves each version with two-factor authentication. See `docs/publishing.md`.

## [1.0.0] - 2026-12-16

### Changed

- First stable release. Commands, flags and the `.clonk/` file formats now follow semantic
  versioning.
- The "no setup yet" message points at both `clonk init` and `clonk user init`.

## [0.9.1] - 2026-12-16

### Changed

- The npm package is named `@prehistoic/clonk`, because npm rejects `clonk` as too similar to
  existing packages. The installed command is still `clonk`.

## [0.9.0] - 2026-12-16

### Added

- npm publishing with trusted publishing (OIDC, provenance) as a job in the release workflow,
  off until the `NPM_PUBLISH` repository variable is `true`; setup in `docs/publishing.md`.

## [0.8.0] - 2026-12-16

### Added

- `clonk completion <bash|zsh|fish>`, built from the real command tree.
- `docs/commands.md` and `docs/gitflow.md`.

## [0.7.0] - 2026-12-16

### Added

- Collaboration files for GitHub (pull request template, bug and feature issue forms, CODEOWNERS)
  and GitLab (merge request template, issue templates). `clonk init` offers the ones for the
  detected host, pre-ticked, so you untick what you do not want.
- CI: `ci/github-ci` and `ci/gitlab-ci` run every check through the wrapper in the strict profile
  with a checksum-verified betterleaks and SHA-pinned actions; `ci/github-claude-review` adds a
  review comment on same-repository pull requests (needs `ANTHROPIC_API_KEY`).
- `repo-file/changelog`, `repo-file/contributing`, `repo-file/pre-commit` (local hooks only) and
  `mcp/context7` (pinned). `hook/run-tool` now also installs the `.betterleaks.toml` the secrets
  scan needs.

- `clonk user init|doctor|diff|upgrade|backup|restore`: manage `~/.claude` (or
  `$CLAUDE_CONFIG_DIR`) with user-level permissions, working preferences and the status line, using
  the same engine, backups and merge as projects.

- Commands `/start`, `/end`, `/plan`, `/commit` and `/learn` and the agents `plan-reviewer`,
  `code-simplifier`, `build-validator` and `test-runner` (default preset).
- Opt-in (full preset): commands `/fix-issue` and `/scaffold`; skills `repo-scaffolding` (with
  per-stack references), `agent-routing` and `security-review`; rules `repo-hygiene` and
  `gitflow`; and the `hook/router` prompt hook that suggests the right helper.

## [0.6.0] - 2026-12-16

### Added

- `hook/guard-sensitive`: a PreToolUse hook (in the default preset) that blocks Bash, Read, Edit and
  Write calls naming secret files, including shell commands such as `cat .env`. It fails closed.
- `hook/commit-gate` (full preset): runs the security checks for the active profile before Claude
  commits.
- `hook/statusline` (default preset): model, git branch, context use, cost and profile in the
  Claude Code status line, using only bash, sed and git.
- `hook/observe` (full preset) and `clonk report`: a local, git-ignored log of tool names and
  timestamps (never commands or contents) and a summary of it, including calls the guard blocked.
- `clonk profile [set <name>]` and the minimal, standard and strict profiles, read by hooks at
  run time.

## [0.5.0] - 2026-12-16

### Added

- Per-stack toolchain manifests (Python, TypeScript, Go, Rust) covering lint, format, type check,
  tests, SAST, dependency audit and secrets scanning.
- Stack components (`stack/python`, `stack/typescript`, `stack/go`, `stack/rust`), generated from
  the toolchain manifests with `npm run stacks`: a tool table, a Commands section in CLAUDE.md and
  permission rules that allow exactly those commands. `clonk init` offers the detected stack's
  toolchain.
- `hook/run-tool`: `.claude/hooks/run-tool.sh <role>` runs a role's tools, passes findings through
  unchanged, skips missing lint/format/test tools with a warning, and refuses to skip missing
  security tools silently (exit 69 in the strict profile).
- `clonk tools [--stack name]` and tool checks in `clonk doctor` (installed, minimum version,
  install command; in the strict profile a missing security tool is a failure).

## [0.4.0] - 2026-12-16

### Added

- `clonk upgrade [--dry-run]`: three-way update of installed files (installed vs. yours vs. new
  templates) with line-based merging, key-based merging for JSON, per-conflict choices, restore of
  missing files, new template files, backup before writing and rollback on failure.
- `clonk backup`, `clonk restore [id] [--list]`, `clonk repair [--dry-run]` and `clonk delete`.
- `.clonk/overrides.json` with `pinned` paths that upgrade never touches.
- `clonk status`, `clonk diff [path]` and `clonk doctor [--json]`: read-only commands that compare
  what clonk installed, what is on disk and what the current templates would install.

## [0.3.0] - 2026-12-16

### Added

- `clonk init`: interactive setup with presets, a component picker, an optional docs browser, a
  review screen and a final confirmation. Nothing is written before the confirmation, cancelling
  writes nothing, existing files are merged or kept (never overwritten silently), and a failure
  rolls every change back.
- Core components: a CLAUDE.md section with working agreements, safe permission defaults
  (including deny rules for secret files), and `.gitignore` entries.
- Detection of stack, git host and branch, read from the files without running git.
- End-to-end tests that drive the built CLI in a pseudo-terminal.
- Component catalog: every installable component carries metadata (what it does, when to use it,
  trade-offs, requirements, presets) that is validated on load.
- `clonk info [component]` shows that documentation in the terminal; `docs/components/` holds the
  generated pages and a test fails if they drift from the templates.
- Seed components: the `/review` command and the Conventional Commits rule.
- Core engine (internal): validated manifest, safe path handling that refuses traversal and symlink
  escapes, atomic file writes, three-way text and JSON merging, managed Markdown sections, and
  timestamped backups with restore.

## [0.2.0] - 2026-12-16

### Added

- Update check: a one-line notice when a newer release exists, cached for 24 hours, silent
  offline, in CI and when output is not a terminal, and easy to turn off.
- `clonk update` and `clonk update --check`.

## [0.1.0] - 2026-12-16

### Added

- CLI entry point with `--version`.
- TypeScript, ESLint, Prettier and Vitest tooling.
- CI workflow (lint, type check, format, tests, build, dependency audit, secrets scan).
- Branch policy workflow enforcing the `feature/*` -> `release/*` -> `main` flow.
- MIT license.
- `install.sh`: curl installer with checksum verification, atomic install and upgrade in place.
- Release workflow: a merge to `main` publishes a GitHub release from the changelog section,
  with a tarball and a checksum file.
