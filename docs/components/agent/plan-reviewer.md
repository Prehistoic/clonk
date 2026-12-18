# agent/plan-reviewer

> Reviews an implementation plan for gaps and risks before work starts

[Back to the component catalog](../README.md)

## What it does

A read-only subagent that critiques a plan: missing steps, unstated assumptions, risky ordering,
untested behaviour, and simpler alternatives.

## When to use it

After `/plan`, before approving a large change. It gives a second opinion with fresh context.

## Trade-offs

It costs a separate model call. It can only read, so it cannot verify claims by running code.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/agents/plan-reviewer.md (created)
