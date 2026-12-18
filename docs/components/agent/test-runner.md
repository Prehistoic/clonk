# agent/test-runner

> Runs the tests and explains failures

[Back to the component catalog](../README.md)

## What it does

A subagent that runs the test suite (or a focused subset), and for each failing test explains what
it checks and why it failed.

## When to use it

After a change, to get a clear pass or fail without the full log in the main session.

## Trade-offs

It runs commands, so it needs the permissions for them. It diagnoses; it does not edit tests or
code.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/agents/test-runner.md (created)
