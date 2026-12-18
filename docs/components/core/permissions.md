# core/permissions

> Safe permission defaults for .claude/settings.json

[Back to the component catalog](../README.md)

## What it does

Adds permission rules to the shared `.claude/settings.json`, creating it if needed. It allows a
few read-only git commands so Claude does not prompt for them, asks before commands that are hard
to undo (`git push`, `git reset`, `git clean`, `rm -rf`, `sudo`), and denies reading or editing
common secret files: `.env` files, private keys, `.npmrc`, `.pypirc`, and the SSH, AWS and GnuPG
directories in your home folder.

## When to use it

In every project. It keeps Claude from touching credentials even when it is asked to explore
freely, and it removes prompts for harmless read-only commands.

## Trade-offs

`deny` and `ask` rules take effect immediately for everyone who clones the repository, but `allow`
rules in a committed file only apply after each teammate trusts the folder in Claude Code. The
`.env` rules are listed by name (`.env`, `.env.local`, `.env.production` and so on) because a
deny rule cannot make an exception for `.env.example`; if your secrets live under another file
name, add a rule for it. Existing entries in your settings.json are kept, and these rules are only
added alongside them.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | ✓ |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/settings.json (merged: existing entries are kept)
