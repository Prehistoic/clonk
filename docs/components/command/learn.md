# command/learn

> Save a lesson learned in this project

[Back to the component catalog](../README.md)

## What it does

Writes a short lesson (what happened, what to do next time) into the git-ignored
`.claude/learnings/` folder, where `/start` reads it.

## When to use it

When something cost you time or surprised you, and you want future sessions to know.

## Trade-offs

Lessons are personal and git-ignored, so teammates do not see them. Put team-wide guidance in
CLAUDE.md or a rule instead.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/learn.md (created)
