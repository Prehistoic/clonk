# command/plan

> Plan a change before making it

[Back to the component catalog](../README.md)

## What it does

Explores the relevant code and produces a short, ordered plan with the files to change, the tests
to add and the risks, then waits for approval.

## When to use it

Before any change that touches more than a couple of files, or when the right approach is not
obvious.

## Trade-offs

It spends tokens exploring before it writes anything. For a one-line fix it is overkill.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/plan.md (created)
