# user/statusline

> The clonk status line in every project

## What it does

Adds ~/.claude/statusline.sh and points your user-level statusLine setting at it: model, git
branch, context use, estimated cost and the clonk profile of the current project.

## When to use it

Once per machine, if you want the same status line everywhere.

## Trade-offs

A project that defines its own statusLine overrides this one. The script needs only bash, sed and
git. If you already have a statusLine in settings.json, yours is kept and this one is not applied.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

- minimal: not included
- default: not included
- custom: not included

## What it changes in your project

- settings.json (merged: existing entries are kept)
- statusline.sh (created)
