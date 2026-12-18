# agent/build-validator

> Runs the project build and checks, and reports failures precisely

[Back to the component catalog](../README.md)

## What it does

A subagent that runs the project's lint, type check and build through the declared toolchain and
reports each failure with its cause.

## When to use it

Before you say work is done, or to triage a failing build without filling the main session with
logs.

## Trade-offs

It runs commands, so it needs the permissions for them. It reports; it does not fix.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/agents/build-validator.md (created)
