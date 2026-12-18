# user/permissions-strict

> Strict permissions: only destructive actions ask, rm -rf and sudo denied

[Back to the component catalog](../README.md)

## What it does

Leaves Claude Code's default permission mode alone. Pushes, resets, cleans, web fetches and merging a pull request or merge request ask
first; `rm -rf` (in its usual spellings) and `sudo` are denied. Force pushes and reading or editing
secrets (.env files, keys, ~/.ssh, ~/.aws, ~/.gnupg, credentials files) are denied, and the auto
mode classifier is told the same in plain words. Pick it with `clonk user init` or
`clonk user permissions strict`.

## When to use it

On a work machine, or anywhere deletions and pushes should never happen without you.

## Trade-offs

The classifier instructions in autoMode are prose, so they steer it but are not a hard guarantee;
the deny rules are. Bash deny rules match the text of a command, so an unusual spelling can
slip past them. autoMode only takes effect from ~/.claude/settings.json, which is where this goes.
The .env rules list common file names because a deny rule cannot make an exception for
.env.example.
It is exclusive with the relaxed level; the full table is in docs/permissions.md.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- settings.json (merged: existing entries are kept)
