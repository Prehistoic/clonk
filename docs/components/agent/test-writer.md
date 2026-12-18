# agent/test-writer

> Writes tests that match the existing style

[Back to the component catalog](../README.md)

## What it does

A subagent that writes tests for given code in the project's existing framework and style, runs
them through the hook wrapper, and reports suspected bugs instead of fixing them. It pairs with
the test-runner agent, which runs tests and explains failures.

## When to use it

When code has no tests or too few, and you want them written without touching the production code.

## Trade-offs

It writes and edits files, and runs the tests. It only writes tests: it never changes production
code, and never weakens or deletes an existing test.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/agents/test-writer.md (created)
