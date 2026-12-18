# user/permissions

> Safe permission defaults for every project, in ~/.claude/settings.json

[Back to the component catalog](../README.md)

## What it does

Adds user-level permission rules that apply in all your projects: read-only git commands are
allowed without prompting, hard-to-undo commands ask first, and reading or editing common secret
files is denied. This is the standard level; `clonk user init` also offers a relaxed and a strict
one, see docs/permissions.md.

## When to use it

Once per machine, so the protection does not depend on each project remembering to add it.

## Trade-offs

Project settings are merged with these, and a deny rule here cannot be overridden by a project.
Existing entries in your settings.json are kept. The .env rules list common names because a deny
rule cannot make an exception for .env.example.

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
