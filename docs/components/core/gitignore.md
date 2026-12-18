# core/gitignore

> Keep personal files, clonk state and secrets out of version control

[Back to the component catalog](../README.md)

## What it does

Adds a clonk-managed section to `.gitignore`, creating the file if needed. It ignores Claude Code's
personal settings file (`.claude/settings.local.json`), the personal learnings store, clonk's
backups and observability data, and common secret files (`.env` variants except `.env.example`,
private keys). It does not ignore `.clonk/manifest.json` or `.clonk/base/`: commit those so the
whole team can upgrade cleanly.

## When to use it

In every project that uses git. It is the safety net behind the permission rules: even if a secret
file exists, it cannot be committed by accident.

## Trade-offs

The patterns are broad on purpose, so a file you genuinely want to commit may be ignored; use a
`!pattern` line outside the clonk section to re-include it. Only the section between the clonk
markers is managed, and the rest of your `.gitignore` is never touched.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | ✓ |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .gitignore (a clonk-managed section is added or updated; the rest is untouched)
