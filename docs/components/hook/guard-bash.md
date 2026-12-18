# hook/guard-bash

> Blocks destructive shell commands and commits or pushes to protected branches

[Back to the component catalog](../README.md)

## What it does

Adds a PreToolUse hook, `.claude/hooks/guard-bash.sh`, that runs before every Bash call and blocks
commands that are hard to undo: `rm -rf` aimed at `/`, `~` or `$HOME`; `curl` or `wget` piped into
`sh` or `bash`; `git push --force` or `-f` (`--force-with-lease` is allowed); `git reset --hard`;
`--no-verify` and `--no-gpg-sign` on `git commit` and `git push`; `sudo`; and `chmod 777`. It also
blocks `git commit` and `git push` on protected branches: `main` always, plus `release/*` when the
project uses the feature, release, main git flow (read from `.clonk/config.json`). Each block
tells Claude what to do instead. It only adds what the `deny` and `ask` rules from
`core/permissions` cannot express, and leaves secret files to `hook/guard-sensitive`.

## When to use it

In any project where Claude runs shell commands, which is nearly all of them. Choose it with a git
flow so the protected branches match how your team ships.

## Trade-offs

It fails closed: if the hook input is empty or cannot be understood, the call is blocked. The
command is split into segments on `;`, `&`, `|` and newlines and each segment is judged alone, so
`echo "rm -rf /"` and `grep sudo notes.md` pass. It reads the shell text, not what the shell will
do, so it can be fooled by indirection such as `bash -c "..."`, variables or aliases, and it
cannot see a branch change made earlier in the same command (it then skips the branch check). It
is a guardrail against mistakes, not a sandbox. It is a plain bash script using `git`, `sed`,
`grep` and `tr`, so it adds a few milliseconds per call.

## Requires

- `bash`
- `git`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/guard-bash.sh (created)
- .claude/settings.json (merged: existing entries are kept)
