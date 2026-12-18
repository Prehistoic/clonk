# skill/tdd

> Implement behaviour test-first: failing test, minimal change, refactor

[Back to the component catalog](../README.md)

## What it does

A procedure for building new behaviour and fixing bugs test-first: write a failing test, make the
smallest change that passes, then refactor with the tests green.

## When to use it

For new features and bug fixes, whenever the behaviour can be pinned down by an automated test.

## Trade-offs

It adds a little ceremony to very small changes and does not suit exploratory spikes. It uses the
test command the project already declares.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/skills/tdd/SKILL.md (created)
