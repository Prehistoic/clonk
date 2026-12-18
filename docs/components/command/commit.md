# command/commit

> Commit the current changes with a Conventional Commits message

[Back to the component catalog](../README.md)

## What it does

Looks at the staged and unstaged changes, groups them into focused commits, and writes each
message in the Conventional Commits format.

## When to use it

When a piece of work is done and checked, and you want clean, reviewable history.

## Trade-offs

It runs `git add` and `git commit` for you, so use it only when you want that. It never pushes and
never rewrites history.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/commit.md (created)
