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

## Agents

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [agent/build-validator](agent/build-validator.md) | Runs the project build and checks, and reports failures precisely | - | yes | yes |
| [agent/code-simplifier](agent/code-simplifier.md) | Suggests simplifications for recently changed code | - | yes | yes |
| [agent/plan-reviewer](agent/plan-reviewer.md) | Reviews an implementation plan for gaps and risks before work starts | - | yes | yes |
| [agent/test-runner](agent/test-runner.md) | Runs the tests and explains failures | - | yes | yes |

## Slash commands

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [command/commit](command/commit.md) | Commit the current changes with a Conventional Commits message | - | yes | yes |
| [command/end](command/end.md) | End a session: check the work, summarise and record lessons | - | yes | yes |
| [command/fix-issue](command/fix-issue.md) | Fix an issue from your Git host: read it, plan, change, test | - | - | yes |
| [command/learn](command/learn.md) | Save a lesson learned in this project | - | yes | yes |
| [command/plan](command/plan.md) | Plan a change before making it | - | yes | yes |
| [command/review](command/review.md) | Review the current changes for correctness, security and clarity | yes | yes | yes |
| [command/scaffold](command/scaffold.md) | Set up or improve the structure of this repository | - | - | yes |
| [command/start](command/start.md) | Begin a session: read the project state and agree on the goal | - | yes | yes |

## Skills

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [skill/agent-routing](skill/agent-routing.md) | Which subagent or command to use for which kind of task | - | - | yes |
| [skill/repo-scaffolding](skill/repo-scaffolding.md) | How to set up or restructure a repository: layout, docs, tests, CI and security | - | - | yes |
| [skill/security-review](skill/security-review.md) | Review changes for security problems and run the stack scanners | - | - | yes |

## Hooks

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [hook/commit-gate](hook/commit-gate.md) | Runs security checks before Claude commits, according to the profile | - | - | yes |
| [hook/guard-sensitive](hook/guard-sensitive.md) | Blocks Claude from reading, editing or shell-accessing secret files | - | yes | yes |
| [hook/observe](hook/observe.md) | Logs which tools Claude uses, locally, for `clonk report` | - | - | yes |
| [hook/router](hook/router.md) | Suggests the right command or agent from your prompt | - | - | yes |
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
| [rule/gitflow](rule/gitflow.md) | Feature, release and main branches with versioned releases | - | - | yes |
| [rule/repo-hygiene](rule/repo-hygiene.md) | A few always-true repository invariants | - | - | yes |

## User-level setup (~/.claude)

| Component | Summary | minimal | default | full |
|---|---|---|---|---|
| [user/permissions](user/permissions.md) | Safe permission defaults for every project, in ~/.claude/settings.json | - | - | - |
| [user/preferences](user/preferences.md) | Your working preferences in ~/.claude/CLAUDE.md, applied to every project | - | - | - |
| [user/statusline](user/statusline.md) | The clonk status line in every project | - | - | - |
