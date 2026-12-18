# Component catalog

Everything clonk can install, with what it does and what it costs. Each name links to a page
with the details; `clonk info <component>` shows the same page in your terminal.

**How to read the tables**

- `minimal`, `default` and `custom` are the presets `clonk init` offers; ✓ means the preset
  includes the component and a dash means it does not. `custom` starts from the default set and
  asks which agents, commands, skills, hooks, rules, MCP servers, CI workflows and repository
  files to keep.
- Notes: "needs" lists commands you must install yourself (clonk never installs them, and
  `clonk doctor` checks them). "git flow" marks components that `clonk init` installs or offers
  only for that git flow.

This directory is generated from the templates. Do not edit it by hand: run `npm run docs`.

## Contents

- [Core setup](#core-setup) (3)
- [Agents](#agents) (6)
- [Slash commands](#slash-commands) (8)
- [Skills](#skills) (9)
- [Hooks](#hooks) (9)
- [Language toolchains](#language-toolchains) (4)
- [Rules](#rules) (6)
- [MCP servers](#mcp-servers) (3)
- [CI workflows](#ci-workflows) (4)
- [Repository files](#repository-files) (6)
- [Collaboration files](#collaboration-files) (5)
- [User-level setup (~/.claude)](#user-level-setup-claude) (7)

## Core setup

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [core/claude-md](core/claude-md.md) | A short project constitution in CLAUDE.md with working agreements for Claude | ✓ | ✓ | ✓ |  |
| [core/gitignore](core/gitignore.md) | Keep personal files, clonk state and secrets out of version control | ✓ | ✓ | ✓ |  |
| [core/permissions](core/permissions.md) | Safe permission defaults for .claude/settings.json | ✓ | ✓ | ✓ |  |

## Agents

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [agent/build-validator](agent/build-validator.md) | Runs the project build and checks, and reports failures precisely | – | ✓ | ✓ |  |
| [agent/code-simplifier](agent/code-simplifier.md) | Suggests simplifications for recently changed code | – | ✓ | ✓ |  |
| [agent/plan-reviewer](agent/plan-reviewer.md) | Reviews an implementation plan for gaps and risks before work starts | – | ✓ | ✓ |  |
| [agent/security-auditor](agent/security-auditor.md) | Read-only security audit of the repository or a branch | – | – | ✓ |  |
| [agent/test-runner](agent/test-runner.md) | Runs the tests and explains failures | – | ✓ | ✓ |  |
| [agent/test-writer](agent/test-writer.md) | Writes tests that match the existing style | – | – | ✓ |  |

## Slash commands

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [command/commit](command/commit.md) | Commit the current changes with a Conventional Commits message | – | ✓ | ✓ |  |
| [command/end](command/end.md) | End a session: check the work, summarise and record lessons | – | ✓ | ✓ |  |
| [command/fix-issue](command/fix-issue.md) | Fix an issue from your Git host: read it, plan, change, test | – | – | ✓ |  |
| [command/learn](command/learn.md) | Save a lesson learned in this project | – | ✓ | ✓ |  |
| [command/plan](command/plan.md) | Plan a change before making it | – | ✓ | ✓ |  |
| [command/review](command/review.md) | Review the current changes for correctness, security and clarity | ✓ | ✓ | ✓ |  |
| [command/scaffold](command/scaffold.md) | Set up or improve the structure of this repository | – | – | ✓ |  |
| [command/start](command/start.md) | Begin a session: read the project state and agree on the goal | – | ✓ | ✓ |  |

## Skills

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [skill/agent-routing](skill/agent-routing.md) | Which subagent or command to use for which kind of task | – | – | ✓ |  |
| [skill/create-issue](skill/create-issue.md) | Draft and file an issue on your Git host after checking templates and duplicates | – | – | ✓ |  |
| [skill/debug](skill/debug.md) | Find a root cause before fixing: reproduce, isolate, hypothesise, verify | – | ✓ | ✓ |  |
| [skill/docs-writer](skill/docs-writer.md) | Write or update README, docs and docstrings from the code | – | – | ✓ |  |
| [skill/refactor](skill/refactor.md) | Restructure code in small, behaviour-preserving steps with tests green | – | ✓ | ✓ |  |
| [skill/release](skill/release.md) | Prepare a release: version bump, changelog, release commit and pull request | – | – | ✓ |  |
| [skill/repo-scaffolding](skill/repo-scaffolding.md) | How to set up or restructure a repository: layout, docs, tests, CI and security | – | – | ✓ |  |
| [skill/security-review](skill/security-review.md) | Review changes for security problems and run the stack scanners | – | – | ✓ |  |
| [skill/tdd](skill/tdd.md) | Implement behaviour test-first: failing test, minimal change, refactor | – | ✓ | ✓ |  |

## Hooks

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [hook/commit-gate](hook/commit-gate.md) | Scans for secrets before Claude commits | – | – | ✓ |  |
| [hook/guard-bash](hook/guard-bash.md) | Blocks destructive shell commands and commits or pushes to protected branches | – | ✓ | ✓ |  |
| [hook/guard-sensitive](hook/guard-sensitive.md) | Blocks Claude from reading, editing or shell-accessing secret files | – | ✓ | ✓ |  |
| [hook/observe](hook/observe.md) | Logs which tools Claude uses, locally, for `clonk report` | – | – | ✓ |  |
| [hook/prompt-secret-scan](hook/prompt-secret-scan.md) | Blocks a prompt that contains an API key, token or private key | – | ✓ | ✓ |  |
| [hook/router](hook/router.md) | Suggests the right command or agent from your prompt | – | – | ✓ |  |
| [hook/run-tool](hook/run-tool.md) | One wrapper that runs the stack's lint, format, test and security tools safely | – | – | – |  |
| [hook/session-context](hook/session-context.md) | Starts every session with the branch, uncommitted work and recent commits in context | – | ✓ | ✓ |  |
| [hook/statusline](hook/statusline.md) | A status line showing repo, branch, model, context bar, cost, lines changed and usage | – | ✓ | ✓ |  |

## Language toolchains

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [stack/go](stack/go.md) | Go toolchain: lint, format, type check, tests and security scanners | – | – | – |  |
| [stack/python](stack/python.md) | Python toolchain: lint, format, type check, tests and security scanners | – | – | – |  |
| [stack/rust](stack/rust.md) | Rust toolchain: lint, format, type check, tests and security scanners | – | – | – |  |
| [stack/typescript](stack/typescript.md) | TypeScript toolchain: lint, format, type check, tests and security scanners | – | – | – |  |

## Rules

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [rule/basic-gitflow](rule/basic-gitflow.md) | Feature branches merged straight into main | – | – | ✓ | git flow: feature to main |
| [rule/conventional-commits](rule/conventional-commits.md) | Conventional Commits and one-concern-per-commit conventions | – | ✓ | ✓ |  |
| [rule/gitflow](rule/gitflow.md) | Feature, release and main branches with versioned releases | – | – | ✓ | git flow: feature to release to main |
| [rule/repo-hygiene](rule/repo-hygiene.md) | A few always-true repository invariants | – | – | ✓ |  |
| [rule/security](rule/security.md) | Security rules loaded in every session | – | ✓ | ✓ |  |
| [rule/testing](rule/testing.md) | Testing rules loaded in every session | – | ✓ | ✓ |  |

## MCP servers

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [mcp/context7](mcp/context7.md) | Up-to-date library documentation for Claude (Context7) | – | – | – |  |
| [mcp/playwright](mcp/playwright.md) | Browser automation for Claude (Playwright) | – | – | – |  |
| [mcp/sequential-thinking](mcp/sequential-thinking.md) | Step-by-step reasoning tool for complex problems (Sequential Thinking) | – | – | – |  |

## CI workflows

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [ci/github-branch-policy](ci/github-branch-policy.md) | GitHub Actions: pull requests into main must come from release/<version> | – | – | ✓ | git flow: feature to release to main |
| [ci/github-ci](ci/github-ci.md) | GitHub Actions: lint, types, tests, static analysis, dependency audit and secrets scan | – | – | ✓ |  |
| [ci/github-claude-review](ci/github-claude-review.md) | GitHub Actions: a Claude review comment on every pull request | – | – | – |  |
| [ci/gitlab-ci](ci/gitlab-ci.md) | GitLab CI: lint, types, tests, static analysis, dependency audit and secrets scan | – | – | ✓ |  |

## Repository files

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [repo-file/adr](repo-file/adr.md) | Architecture decision records in the Nygard format | – | – | ✓ |  |
| [repo-file/changelog](repo-file/changelog.md) | A CHANGELOG.md in Keep a Changelog format | – | – | ✓ |  |
| [repo-file/contributing](repo-file/contributing.md) | A short CONTRIBUTING.md describing the workflow | – | – | ✓ |  |
| [repo-file/pre-commit](repo-file/pre-commit.md) | A pre-commit configuration that runs the secrets scan and linter | – | – | ✓ |  |
| [repo-file/renovate](repo-file/renovate.md) | Renovate dependency updates, targeting the default branch | – | – | ✓ | git flow: feature to main |
| [repo-file/renovate-release](repo-file/renovate-release.md) | Renovate dependency updates, targeting release branches only | – | – | ✓ | git flow: feature to release to main |

## Collaboration files

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [scm-file/github-codeowners](scm-file/github-codeowners.md) | A CODEOWNERS file, ready to fill in | – | – | – |  |
| [scm-file/github-issue-templates](scm-file/github-issue-templates.md) | Bug report and feature request issue forms | – | – | – |  |
| [scm-file/github-pr-template](scm-file/github-pr-template.md) | A pull request template with a checklist for tests, scans and changelog | – | – | – |  |
| [scm-file/gitlab-issue-templates](scm-file/gitlab-issue-templates.md) | Bug and feature issue templates | – | – | – |  |
| [scm-file/gitlab-mr-template](scm-file/gitlab-mr-template.md) | A merge request template with a checklist for tests, scans and changelog | – | – | – |  |

## User-level setup (~/.claude)

| Component | Summary | minimal | default | custom | Notes |
|---|---|:---:|:---:|:---:|---|
| [user/attribution](user/attribution.md) | No Claude attribution in commits and pull requests | – | – | – |  |
| [user/permissions](user/permissions.md) | Safe permission defaults for every project, in ~/.claude/settings.json | – | – | – |  |
| [user/preferences](user/preferences.md) | Your working preferences in ~/.claude/CLAUDE.md, applied to every project | – | – | – |  |
| [user/privacy](user/privacy.md) | Turn off telemetry, error reporting and other non-essential traffic | – | – | – |  |
| [user/rtk](user/rtk.md) | Run Bash commands through rtk, which shortens their output | – | – | – | needs `rtk` |
| [user/statusline](user/statusline.md) | The clonk status line in every project | – | – | – |  |
| [user/voice](user/voice.md) | Voice dictation on, in tap mode | – | – | – |  |
