# user/permissions-relaxed

> Relaxed permissions: auto mode, with force pushes and secrets blocked

[Back to the component catalog](../README.md)

## What it does

Sets Claude Code's default permission mode to auto, so the classifier decides instead of asking
you each time. Only `sudo` and merging a pull request or merge request ask. Force pushes and reading or editing secrets (.env files, keys,
~/.ssh, ~/.aws, ~/.gnupg, credentials files) are denied, and the auto mode classifier is told the
same in plain words. Pick it with `clonk user init` or `clonk user permissions relaxed`.

## When to use it

On a machine where you work on projects of your own and want as few prompts as possible.

## Trade-offs

Needs a Claude Code version and plan where auto mode is available; otherwise Claude Code falls
back to asking in the normal way.
The classifier instructions in autoMode are prose, so they steer it but are not a hard guarantee;
the deny rules are. Bash deny rules match the text of a command, so an unusual spelling can
slip past them. autoMode only takes effect from ~/.claude/settings.json, which is where this goes.
The .env rules list common file names because a deny rule cannot make an exception for
.env.example.
It is exclusive with the strict level; the full table is in docs/permissions.md.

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
