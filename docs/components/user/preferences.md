# user/preferences

> Your working preferences in ~/.claude/CLAUDE.md, applied to every project

[Back to the component catalog](../README.md)

## What it does

Adds a clonk-managed section to ~/.claude/CLAUDE.md with engineering, security, safety and commit
preferences: small focused changes, Conventional Commits, tests with every change, no secrets, ask
before destructive actions, feature branches, and no attribution lines in commits.

## When to use it

Once per machine, to have Claude follow the same habits in every repository without repeating
them.

## Trade-offs

Everything in CLAUDE.md is read in every session of every project, so the section is short.
Project CLAUDE.md files can add to it. Edit the text after installing if a preference does not
suit you; clonk shows the difference before replacing an edit on upgrade. The no-attribution line
is a preference, so remove it if you want attribution. That line only asks Claude to leave
attribution out; the reliable mechanism is the `user/attribution` setting, which stops Claude Code
adding it. The line stays valid on its own if you do not install that component.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
