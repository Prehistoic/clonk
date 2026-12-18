# skill/debug

> Find a root cause before fixing: reproduce, isolate, hypothesise, verify

[Back to the component catalog](../README.md)

## What it does

A procedure for investigating failing tests and unexpected behaviour: reproduce it, narrow it
down, form and test hypotheses, and only then fix it, ending with a regression test.

## When to use it

When a test fails, a command errors or behaviour differs from what was expected and the cause is
not obvious.

## Trade-offs

It slows down fixes that are obvious at a glance. If the test-runner agent is installed, the
procedure may hand it the test runs; it works without it.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/skills/debug/SKILL.md (created)
