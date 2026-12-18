# user/attribution

> No Claude attribution in commits and pull requests

[Back to the component catalog](../README.md)

## What it does

Sets attribution.commit and attribution.pr to empty strings in ~/.claude/settings.json, so Claude
Code adds no Co-Authored-By trailer to commits and no attribution line to pull request
descriptions.

## When to use it

Once per machine, if you do not want commits and pull requests to mention the assistant in any
project.

## Trade-offs

This is the reliable mechanism: Claude Code adds the trailer itself, so a CLAUDE.md instruction
alone can be overridden. It is invisible to reviewers, so teammates cannot tell which commits had
assistance. A project can still set its own attribution, and a value you already have in
settings.json is kept. The no-attribution line of user/preferences stays valid on its own.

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
