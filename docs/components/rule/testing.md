# rule/testing

> Testing rules loaded in every session

[Back to the component catalog](../README.md)

## What it does

Short testing rules Claude follows in every session: a behaviour change comes with a test, a bug
fix starts with a failing regression test, tests are deterministic and isolated, and failures are
reported honestly instead of being papered over.

## When to use it

In any repository with automated tests, or one that should get them.

## Trade-offs

Claude will write tests first for bug fixes, which is slower for quick patches. Rules load into
every session, so this one is kept short.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/rules/testing.md (created)
