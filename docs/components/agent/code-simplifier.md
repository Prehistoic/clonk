# agent/code-simplifier

> Suggests simplifications for recently changed code

[Back to the component catalog](../README.md)

## What it does

A read-only subagent that looks at a diff and points out needless complexity: dead code,
duplication, over-abstraction and unclear names.

## When to use it

After a feature works and its tests pass, before review.

## Trade-offs

It only suggests; you or Claude apply the changes. It can miss context that is outside the diff.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/agents/code-simplifier.md (created)
