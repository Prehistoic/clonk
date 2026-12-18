# repo-file/adr

> Architecture decision records in the Nygard format

[Back to the component catalog](../README.md)

## What it does

Adds docs/adr/ with an ADR template and a first record that adopts the practice. A CLAUDE.md
section tells Claude to propose an ADR for significant architectural decisions and to wait for
your approval before recording one.

## When to use it

In projects where design decisions need a durable record of why, such as long-lived or
multi-contributor codebases.

## Trade-offs

ADRs only help if they are maintained. Stale or missing records are worse than none, and Claude
only proposes a record: you still review and approve each one.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
- docs/adr/0001-record-architecture-decisions.md (created)
- docs/adr/template.md (created)
