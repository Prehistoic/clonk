# hook/observe

> Logs which tools Claude uses, locally, for `clonk report`

[Back to the component catalog](../README.md)

## What it does

Adds a PostToolUse hook, `.claude/hooks/observe.sh`, that appends one line per tool call to
`.clonk/observability/events.jsonl`: a timestamp and the tool name. The secret-file guard also
records the calls it blocks there once the file's folder exists. `clonk report` summarises it.

## When to use it

When you want to see how Claude actually works in your project: which tools it leans on, how
often the guards fire. Useful for tuning permissions.

## Trade-offs

Nothing leaves your machine, and the folder is git-ignored. Only tool names and timestamps are
recorded, never commands, paths or file contents. The log grows without limit, so delete it when
it gets large. The hook runs after every tool call and adds a few milliseconds each time.

## Requires

- `bash`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/observe.sh (created)
- .claude/settings.json (merged: existing entries are kept)
