# Component catalog

Everything clonk can install, with what it does and what it costs. Run `clonk info <component>`
for the same information in your terminal.

This directory is generated from the templates. Do not edit it by hand: run `npm run docs`.

## Core setup

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [core/claude-md](core/claude-md.md) | A short project constitution in CLAUDE.md with working agreements for Claude | yes | yes | yes |
| [core/gitignore](core/gitignore.md) | Keep personal files, clonk state and secrets out of version control | yes | yes | yes |
| [core/permissions](core/permissions.md) | Safe permission defaults for .claude/settings.json | yes | yes | yes |

## Slash commands

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [command/review](command/review.md) | Review the current changes for correctness, security and clarity | yes | yes | yes |

## Hooks

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [hook/commit-gate](hook/commit-gate.md) | Runs security checks before Claude commits, according to the profile | - | - | yes |
| [hook/guard-sensitive](hook/guard-sensitive.md) | Blocks Claude from reading, editing or shell-accessing secret files | - | yes | yes |
| [hook/observe](hook/observe.md) | Logs which tools Claude uses, locally, for `clonk report` | - | - | yes |
| [hook/run-tool](hook/run-tool.md) | One wrapper that runs the stack's lint, format, test and security tools safely | - | - | - |
| [hook/statusline](hook/statusline.md) | A status line showing model, git branch, context use, cost and profile | - | yes | yes |

## Language toolchains

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [stack/go](stack/go.md) | Go toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/python](stack/python.md) | Python toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/rust](stack/rust.md) | Rust toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/typescript](stack/typescript.md) | TypeScript toolchain: lint, format, type check, tests and security scanners | - | - | - |

## Rules

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [rule/conventional-commits](rule/conventional-commits.md) | Conventional Commits and one-concern-per-commit conventions | - | yes | yes |
