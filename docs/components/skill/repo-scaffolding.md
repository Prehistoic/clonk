# skill/repo-scaffolding

> How to set up or restructure a repository: layout, docs, tests, CI and security

[Back to the component catalog](../README.md)

## What it does

The full procedure for creating repository content: layout per stack, README, LICENSE, CHANGELOG,
.gitignore, CONTRIBUTING, tests, CI, pre-commit and security tooling. Per-stack detail lives in
reference files that load only when needed.

## When to use it

When creating a new project or filling in what an existing one lacks. Claude loads it on demand,
so it costs nothing in sessions that do not scaffold.

## Trade-offs

It is guidance, not automation: Claude still writes the files and you review them. It assumes the
tools in `.clonk/` and the toolchain table, so it is most useful with a stack component installed.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/repo-scaffolding/SKILL.md (created)
- .claude/skills/repo-scaffolding/references/go.md (created)
- .claude/skills/repo-scaffolding/references/python.md (created)
- .claude/skills/repo-scaffolding/references/rust.md (created)
- .claude/skills/repo-scaffolding/references/typescript.md (created)
