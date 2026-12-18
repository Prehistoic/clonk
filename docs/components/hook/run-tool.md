# hook/run-tool

> One wrapper that runs the stack's lint, format, test and security tools safely

[Back to the component catalog](../README.md)

## What it does

Adds `.claude/hooks/run-tool.sh <role>`, which runs the tools your stack declares for a role
(`lint`, `format`, `typecheck`, `test`, `sast`, `deps-audit` or `secrets`) from
`.claude/toolchain/<stack>.tsv`. It keeps three outcomes apart: the tool ran and found nothing
(exit 0), the tool ran and found problems (its own exit code, unchanged), and the tool is
missing. A missing lint, format, type-check or test tool prints one warning and is skipped, so a
missing tool never blocks work. A missing security tool (`sast`, `deps-audit`, `secrets`) prints
a loud warning, but does not block.

## When to use it

Whenever you set up a language toolchain. Hooks, slash commands and CI use this wrapper instead
of calling tools directly, so they all behave the same when a tool is not installed.

## Trade-offs

It is a bash script that needs only `sed` and `bash`, with no Node or jq. It reads the stack
from `.clonk/config.json`; set `CLONK_STACK` to override it for one run. It adds `Bash(.claude/hooks/run-tool.sh *)` to the allowed commands, so Claude can run the
project's own checks without prompting.

## Requires

- `bash`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .betterleaks.toml (created)
- .claude/hooks/run-tool.sh (created)
- .claude/settings.json (merged: existing entries are kept)
