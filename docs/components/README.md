# Component catalog

Everything clonk can install, with what it does and what it costs. Run `clonk info <component>`
for the same information in your terminal.

This directory is generated from the templates. Do not edit it by hand: run `npm run docs`.

## Core setup

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [core/claude-md](core/claude-md.md) | A short project constitution in CLAUDE.md with working agreements for Claude | yes | yes | yes |
| [core/gitignore](core/gitignore.md) | Keep personal files, clonk state and secrets out of version control | yes | yes | yes |
| [core/permissions](core/permissions.md) | Safe permission defaults for .claude/settings.json | yes | yes | yes |

## Agents

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [agent/build-validator](agent/build-validator.md) | Runs the project build and checks, and reports failures precisely | - | yes | yes |
| [agent/code-simplifier](agent/code-simplifier.md) | Suggests simplifications for recently changed code | - | yes | yes |
| [agent/plan-reviewer](agent/plan-reviewer.md) | Reviews an implementation plan for gaps and risks before work starts | - | yes | yes |
| [agent/security-auditor](agent/security-auditor.md) | Read-only security audit of the repository or a branch | - | - | yes |
| [agent/test-runner](agent/test-runner.md) | Runs the tests and explains failures | - | yes | yes |
| [agent/test-writer](agent/test-writer.md) | Writes tests that match the existing style | - | - | yes |

## Slash commands

| Component | Summary | minimal | default | custom |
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

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [skill/agent-routing](skill/agent-routing.md) | Which subagent or command to use for which kind of task | - | - | yes |
| [skill/create-issue](skill/create-issue.md) | Draft and file an issue on your Git host after checking templates and duplicates | - | - | yes |
| [skill/debug](skill/debug.md) | Find a root cause before fixing: reproduce, isolate, hypothesise, verify | - | yes | yes |
| [skill/docs-writer](skill/docs-writer.md) | Write or update README, docs and docstrings from the code | - | - | yes |
| [skill/refactor](skill/refactor.md) | Restructure code in small, behaviour-preserving steps with tests green | - | yes | yes |
| [skill/release](skill/release.md) | Prepare a release: version bump, changelog, release commit and pull request | - | - | yes |
| [skill/repo-scaffolding](skill/repo-scaffolding.md) | How to set up or restructure a repository: layout, docs, tests, CI and security | - | - | yes |
| [skill/security-review](skill/security-review.md) | Review changes for security problems and run the stack scanners | - | - | yes |
| [skill/tdd](skill/tdd.md) | Implement behaviour test-first: failing test, minimal change, refactor | - | yes | yes |

## Hooks

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [hook/commit-gate](hook/commit-gate.md) | Scans for secrets before Claude commits | - | - | yes |
| [hook/guard-bash](hook/guard-bash.md) | Blocks destructive shell commands and commits or pushes to protected branches | - | yes | yes |
| [hook/guard-sensitive](hook/guard-sensitive.md) | Blocks Claude from reading, editing or shell-accessing secret files | - | yes | yes |
| [hook/observe](hook/observe.md) | Logs which tools Claude uses, locally, for `clonk report` | - | - | yes |
| [hook/prompt-secret-scan](hook/prompt-secret-scan.md) | Blocks a prompt that contains an API key, token or private key | - | yes | yes |
| [hook/router](hook/router.md) | Suggests the right command or agent from your prompt | - | - | yes |
| [hook/run-tool](hook/run-tool.md) | One wrapper that runs the stack's lint, format, test and security tools safely | - | - | - |
| [hook/session-context](hook/session-context.md) | Starts every session with the branch, uncommitted work and recent commits in context | - | yes | yes |
| [hook/statusline](hook/statusline.md) | A status line showing repo, branch, model, context bar, cost, lines changed and usage | - | yes | yes |

## Language toolchains

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [stack/go](stack/go.md) | Go toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/python](stack/python.md) | Python toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/rust](stack/rust.md) | Rust toolchain: lint, format, type check, tests and security scanners | - | - | - |
| [stack/typescript](stack/typescript.md) | TypeScript toolchain: lint, format, type check, tests and security scanners | - | - | - |

## Rules

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [rule/basic-gitflow](rule/basic-gitflow.md) | Feature branches merged straight into main | - | - | yes |
| [rule/conventional-commits](rule/conventional-commits.md) | Conventional Commits and one-concern-per-commit conventions | - | yes | yes |
| [rule/gitflow](rule/gitflow.md) | Feature, release and main branches with versioned releases | - | - | yes |
| [rule/repo-hygiene](rule/repo-hygiene.md) | A few always-true repository invariants | - | - | yes |
| [rule/security](rule/security.md) | Security rules loaded in every session | - | yes | yes |
| [rule/testing](rule/testing.md) | Testing rules loaded in every session | - | yes | yes |

## MCP servers

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [mcp/context7](mcp/context7.md) | Up-to-date library documentation for Claude (Context7) | - | - | - |
| [mcp/playwright](mcp/playwright.md) | Browser automation for Claude (Playwright) | - | - | - |
| [mcp/sequential-thinking](mcp/sequential-thinking.md) | Step-by-step reasoning tool for complex problems (Sequential Thinking) | - | - | - |

## CI workflows

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [ci/github-branch-policy](ci/github-branch-policy.md) | GitHub Actions: pull requests into main must come from release/<version> | - | - | yes |
| [ci/github-ci](ci/github-ci.md) | GitHub Actions: lint, types, tests, static analysis, dependency audit and secrets scan | - | - | yes |
| [ci/github-claude-review](ci/github-claude-review.md) | GitHub Actions: a Claude review comment on every pull request | - | - | - |
| [ci/gitlab-ci](ci/gitlab-ci.md) | GitLab CI: lint, types, tests, static analysis, dependency audit and secrets scan | - | - | yes |

## Repository files

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [repo-file/adr](repo-file/adr.md) | Architecture decision records in the Nygard format | - | - | yes |
| [repo-file/changelog](repo-file/changelog.md) | A CHANGELOG.md in Keep a Changelog format | - | - | yes |
| [repo-file/contributing](repo-file/contributing.md) | A short CONTRIBUTING.md describing the workflow | - | - | yes |
| [repo-file/pre-commit](repo-file/pre-commit.md) | A pre-commit configuration that runs the secrets scan and linter | - | - | yes |
| [repo-file/renovate](repo-file/renovate.md) | Renovate dependency updates, targeting the default branch | - | - | yes |
| [repo-file/renovate-release](repo-file/renovate-release.md) | Renovate dependency updates, targeting release branches only | - | - | yes |

## Collaboration files

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [scm-file/github-codeowners](scm-file/github-codeowners.md) | A CODEOWNERS file, ready to fill in | - | - | - |
| [scm-file/github-issue-templates](scm-file/github-issue-templates.md) | Bug report and feature request issue forms | - | - | - |
| [scm-file/github-pr-template](scm-file/github-pr-template.md) | A pull request template with a checklist for tests, scans and changelog | - | - | - |
| [scm-file/gitlab-issue-templates](scm-file/gitlab-issue-templates.md) | Bug and feature issue templates | - | - | - |
| [scm-file/gitlab-mr-template](scm-file/gitlab-mr-template.md) | A merge request template with a checklist for tests, scans and changelog | - | - | - |

## User-level setup (~/.claude)

| Component | Summary | minimal | default | custom |
|---|---|---|---|---|
| [user/attribution](user/attribution.md) | No Claude attribution in commits and pull requests | - | - | - |
| [user/permissions](user/permissions.md) | Safe permission defaults for every project, in ~/.claude/settings.json | - | - | - |
| [user/preferences](user/preferences.md) | Your working preferences in ~/.claude/CLAUDE.md, applied to every project | - | - | - |
| [user/privacy](user/privacy.md) | Turn off telemetry, error reporting and other non-essential traffic | - | - | - |
| [user/rtk](user/rtk.md) | Run Bash commands through rtk, which shortens their output | - | - | - |
| [user/statusline](user/statusline.md) | The clonk status line in every project | - | - | - |
| [user/voice](user/voice.md) | Voice dictation on, in tap mode | - | - | - |
