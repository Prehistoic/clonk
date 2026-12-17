# hook/statusline

> A status line showing model, git branch, context use and cost

## What it does

Adds `.claude/statusline.sh` and points Claude Code's `statusLine` setting at it. The line looks
like `Opus · main · ctx 8% · $0.01`: the model, the git branch, how much of the
context window is used, and the estimated session cost.

## When to use it

When you want context and cost always in view, so you notice a session filling up before it
forgets things.

## Trade-offs

The script runs after every update of the conversation, so it stays tiny: only bash, sed and
git, no jq. It reads the session JSON that Claude Code provides; if a field is missing it
leaves that part out. The cost is an estimate computed by Claude Code. If you already have a
`statusLine` in `.claude/settings.json`, yours is kept and this one is not applied.

## Requires

- `bash`
- `git`

## Included in presets

- minimal: not included
- default: included
- full: included

## What it changes in your project

- .claude/settings.json (merged: existing entries are kept)
- .claude/statusline.sh (created)
