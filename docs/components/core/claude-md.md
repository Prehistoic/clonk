# core/claude-md

> A short project constitution in CLAUDE.md with working agreements for Claude

[Back to the component catalog](../README.md)

## What it does

Adds a clonk-managed section to CLAUDE.md, creating the file if it does not exist. The section
sets working agreements Claude follows in every session: plan before large changes, keep changes
small and focused, verify before saying work is done, never put secrets in code or logs, and ask
before destructive or hard-to-reverse actions. It is deliberately short, because CLAUDE.md is
loaded into every session; detailed guidance belongs in rules and skills that load on demand.

## When to use it

In every project. This is the foundation the other components build on.

## Trade-offs

Everything in CLAUDE.md costs context in every session, so the section stays brief. Only the part
between the clonk markers is managed: your own text above and below it is never touched, and
`clonk upgrade` only rewrites the managed part. If you edit inside the markers, clonk shows you
the difference and asks before replacing your edit.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | ✓ |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
