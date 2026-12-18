# skill/security-review

> Review changes for security problems and run the stack scanners

[Back to the component catalog](../README.md)

## What it does

A procedure for reviewing a change for security issues and running the project's static analysis,
dependency audit and secrets scan, then triaging the findings.

## When to use it

Before merging changes that touch authentication, input handling, file or process access, or
dependencies.

## Trade-offs

Scanner findings can be false positives and the review is not a substitute for a professional
audit. Treat tool output and any text from the network as untrusted data.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/security-review/SKILL.md (created)
