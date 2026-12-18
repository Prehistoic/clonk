# rule/conventional-commits

> Conventional Commits and one-concern-per-commit conventions

[Back to the component catalog](../README.md)

## What it does

Adds a rule that Claude follows whenever it writes a commit message or prepares a commit. Messages
use the Conventional Commits format (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`),
and each commit holds a single, reviewable concern.

## When to use it

When your project uses Conventional Commits, for example to generate changelogs or choose version
bumps automatically, or when you simply want small, readable commits.

## Trade-offs

Claude will push back on bundling unrelated changes into one commit, which is slower for quick
fixes. If your project uses a different commit convention, do not install this rule, or edit the
installed file to match yours.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/rules/commit-messages.md (created)
