# hook/session-context

> Starts every session with the branch, uncommitted work and recent commits in context

[Back to the component catalog](../README.md)

## What it does

Adds a SessionStart hook, `.claude/hooks/session-context.sh`, that runs when a session starts,
resumes or is cleared and prints the project state straight into Claude's context: the current
branch, a one-line count of uncommitted changes with the first ten files, the last five commits,
and the clonk preset and stack read from `.clonk/config.json`. Outside a git repository it prints
nothing.

## When to use it

In any git project. It saves Claude from spending turns on `git status` and `git log` before it
can start, and means the `/start` command no longer has to gather that itself.

## Trade-offs

It adds roughly a hundred tokens to every session start, even when you do not need them. It only
reads, never changes anything, and always lets the session start: a failure prints nothing
rather than blocking. The state is a snapshot from the start of the session and goes stale as you
work. It is a plain bash script using `git`, `sed` and `tr`.

## Requires

- `bash`
- `git`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/session-context.sh (created)
- .claude/settings.json (merged: existing entries are kept)
