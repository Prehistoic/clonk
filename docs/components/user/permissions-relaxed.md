# user/permissions-relaxed

> Relaxed permissions for personal projects: fewer prompts, secrets still blocked

[Back to the component catalog](../README.md)

## What it does

The relaxed level of the user-level permissions. Edits in the working folder are accepted without
asking, everyday git and test/lint/build commands are allowed, and what is hard to undo (push,
reset, clean, rm -rf, sudo) still asks first. It denies exactly what the standard level denies
(secret files, ~/.ssh, ~/.aws, ~/.gnupg) and, on top, every force push. Pick it with
`clonk user init` or `clonk user permissions relaxed`.

## When to use it

On a machine where you work on personal projects and the standard prompts get in the way.

## Trade-offs

Claude Code can change files in the working folder and commit without asking. Bash rules match
command text, so they reduce risk but are not a sandbox. It is exclusive with the standard and
strict levels; the full table is in docs/permissions.md.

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
