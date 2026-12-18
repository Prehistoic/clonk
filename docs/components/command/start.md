# command/start

> Begin a session: read the project state and agree on the goal

[Back to the component catalog](../README.md)

## What it does

Reads CLAUDE.md, recent commits, the working tree and any saved lessons, then summarises where the
project stands and asks what to do first.

## When to use it

At the start of a session, especially when you have been away from the project for a while.

## Trade-offs

It spends a little context up front reading git history and the learnings folder. It only reads;
it never edits.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/start.md (created)
