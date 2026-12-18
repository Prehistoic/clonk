# command/end

> End a session: check the work, summarise and record lessons

[Back to the component catalog](../README.md)

## What it does

Checks that the working tree is in a sensible state, summarises what was done and what is left,
and reminds you to run the `code-simplifier` agent on a finished feature, and offers to record anything
worth remembering for next time.

## When to use it

Before you close a session, so the next one starts with an accurate picture.

## Trade-offs

It only reads and writes under `.claude/learnings/`. It does not commit or push.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/end.md (created)
