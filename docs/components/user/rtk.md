# user/rtk

> Run Bash commands through rtk, which shortens their output

[Back to the component catalog](../README.md)

## What it does

Adds a PreToolUse hook for the Bash tool to ~/.claude/settings.json that runs `rtk hook claude`.
rtk (https://github.com/rtk-ai/rtk) is a separate command-line tool that condenses command output
to save tokens. clonk only adds the hook: it does not run `rtk init -g` and never downloads or
installs the binary.

## When to use it

Once per machine, after you have installed rtk yourself, if you want shorter command output in
every project.

## Trade-offs

Needs the rtk binary on your PATH; without it the hook cannot run, and `clonk
doctor` reports that. This is the only user component with an external dependency, so it is not
selected by default in `clonk user init`. Condensed output can hide detail Claude would have
needed. Remove the hook (or run `clonk user restore`) to turn it off.

## Requires

Nothing beyond Claude Code itself.

## Required commands

Install these yourself; clonk never installs them. `clonk doctor` checks they are on your PATH.

- `rtk`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- settings.json (merged: existing entries are kept)
