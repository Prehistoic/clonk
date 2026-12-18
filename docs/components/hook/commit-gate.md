# hook/commit-gate

> Scans for secrets before Claude commits

[Back to the component catalog](../README.md)

## What it does

Adds a PreToolUse hook, `.claude/hooks/commit-gate.sh`, that notices when Claude is about to run
`git commit` and first runs the secrets scan through `.claude/hooks/run-tool.sh`. If the scan
finds problems the commit is blocked and Claude sees the findings.

## When to use it

When you want a committed secret to be caught before it enters history, not after CI fails. It needs a stack toolchain (`stack/<name>`) and the `hook/run-tool`
wrapper to have something to run.

## Trade-offs

Every commit waits for the scanners, so a slow scanner slows commits (the secrets scan reads git
history). It only sees commits made by Claude through the Bash tool, not commits you make in your
own terminal; pre-commit hooks and CI cover those. A missing scanner only warns, so the
commit goes ahead; CI is where a missing tool should fail.

## Requires

- `bash`
- `hook/run-tool`
- `a stack toolchain (stack/<name>)`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/commit-gate.sh (created)
- .claude/settings.json (merged: existing entries are kept)
