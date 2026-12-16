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

## Rules

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [rule/conventional-commits](rule/conventional-commits.md) | Conventional Commits and one-concern-per-commit conventions | - | yes | yes |
