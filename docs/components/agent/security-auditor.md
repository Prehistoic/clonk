# agent/security-auditor

> Read-only security audit of the repository or a branch

[Back to the component catalog](../README.md)

## What it does

A read-only subagent that audits the whole repository, or the changes on a branch, for security
problems, runs the stack scanners through the hook wrapper, and reports findings by severity. It
complements the security-review skill, whose steps it follows when that skill is installed.

## When to use it

For a thorough audit with the long output kept out of the main session, for example before a
release or when a branch touches authentication, input handling or dependencies.

## Trade-offs

It runs the scanners and read-only git commands, so it needs the permissions for them. It reports;
it never edits files or installs anything.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/agents/security-auditor.md (created)
