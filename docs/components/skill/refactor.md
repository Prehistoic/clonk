# skill/refactor

> Restructure code in small, behaviour-preserving steps with tests green

[Back to the component catalog](../README.md)

## What it does

A procedure for restructuring code without changing what it does: pin the current behaviour with
characterization tests, then change the structure one small step at a time, one commit per step.

## When to use it

When code works but is hard to read, change or extend, and you want to restructure it safely.

## Trade-offs

It is slower than editing freely and needs tests around the area first. It applies changes; for
read-only suggestions on a diff use the code-simplifier agent instead.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/skills/refactor/SKILL.md (created)
