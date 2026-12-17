# hook/commit-gate

> Runs security checks before Claude commits, according to the profile

## What it does

Adds a PreToolUse hook, `.claude/hooks/commit-gate.sh`, that notices when Claude is about to run
`git commit` and first runs the project's security checks through `.claude/hooks/run-tool.sh`.
What runs depends on the profile: `minimal` does nothing, `standard` scans for secrets, and
`strict` also runs static security analysis and the dependency audit. If a check finds problems
the commit is blocked and Claude sees the findings.

## When to use it

When you want a committed secret or a known-vulnerable dependency to be caught before it enters
history, not after CI fails. It needs a stack toolchain (`stack/<name>`) and the `hook/run-tool`
wrapper to have something to run.

## Trade-offs

Every commit waits for the scanners, so a slow scanner slows commits (the secrets scan reads git
history). It only sees commits made by Claude through the Bash tool, not commits you make in your
own terminal; pre-commit hooks and CI cover those. In the `standard` profile a missing scanner
only warns, so the commit goes ahead; in `strict` it is blocked. Change the profile with
`clonk profile set`.

## Requires

- `bash`
- `hook/run-tool`
- `a stack toolchain (stack/<name>)`

## Included in presets

- minimal: not included
- default: not included
- custom: included

## What it changes in your project

- .claude/hooks/commit-gate.sh (created)
- .claude/settings.json (merged: existing entries are kept)
