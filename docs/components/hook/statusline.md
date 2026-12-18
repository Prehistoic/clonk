# hook/statusline

> A status line showing repo, branch, model, context bar, cost, lines changed and usage

[Back to the component catalog](../README.md)

## What it does

Adds `.claude/statusline.sh` and points Claude Code's `statusLine` setting at it. It prints one
row: the repo and git branch, the model with a context-use bar, the estimated session cost, the
lines added and removed, and the 5-hour and weekly usage bars when your plan reports them.

## When to use it

When you want context and cost always in view, so you notice a session filling up before it
forgets things.

## Trade-offs

The script runs after every update of the conversation. It needs bash, git and jq, and reads the
session JSON that Claude Code provides; a missing field is left out. The cost is an estimate
computed by Claude Code. If you already have a `statusLine` in `.claude/settings.json`, yours is
kept and this one is not applied.

## Requires

- `bash`
- `git`
- `jq`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/settings.json (merged: existing entries are kept)
- .claude/statusline.sh (created)
