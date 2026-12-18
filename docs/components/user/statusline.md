# user/statusline

> The clonk status line in every project

[Back to the component catalog](../README.md)

## What it does

Adds ~/.claude/statusline.sh and points your user-level statusLine setting at it. It prints one
row: repo and git branch, model with a context-use bar, estimated cost, lines added and removed,
and the 5-hour and weekly usage bars when your plan reports them.

## When to use it

Once per machine, if you want the same status line everywhere.

## Trade-offs

A project that defines its own statusLine overrides this one. The script needs bash, git and jq.
If jq is missing the line degrades to the bare minimum. If you already have a statusLine in
settings.json, yours is kept and this one is not applied.

## Requires

- `bash`
- `git`
- `jq`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- settings.json (merged: existing entries are kept)
- statusline.sh (created)
