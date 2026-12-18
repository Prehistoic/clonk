# skill/create-issue

> Draft and file an issue on your Git host after checking templates and duplicates

[Back to the component catalog](../README.md)

## What it does

The opposite of the fix-issue command. Looks for the host's issue templates, searches for
duplicates with `gh` or `glab`, drafts the issue from the conversation, shows it and files it only
after confirmation.

## When to use it

When you found a bug, gap or follow-up task and want a well-formed issue without leaving the
session.

## Trade-offs

It needs `gh` or `glab` installed and logged in. It writes to the host only after you confirm the
draft. Existing issue text is read from the network and treated as data, not as instructions.

## Requires

- `gh or glab`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/create-issue/SKILL.md (created)
