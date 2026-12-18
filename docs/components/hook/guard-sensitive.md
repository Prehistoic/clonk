# hook/guard-sensitive

> Blocks Claude from reading, editing or shell-accessing secret files

[Back to the component catalog](../README.md)

## What it does

Adds a PreToolUse hook, `.claude/hooks/guard-sensitive.sh`, that runs before Bash, Read, Edit,
Write, MultiEdit and NotebookEdit calls and blocks any that name a secret file: `.env` and
`.env.*` (but not `.env.example`, `.env.sample`, `.env.template` or `.env.dist`), `*.pem`,
`*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*`, `credentials.json`, `.npmrc`,
`.pypirc`, `.netrc`, and anything under `.ssh`, `.aws` or `.gnupg`. Blocked calls are refused with
a message that tells Claude why. It is the second layer behind the `deny` rules from
`core/permissions`: it also catches shell commands such as `cat .env` or `cp ~/.ssh/id_rsa /tmp`,
which deny rules cannot express.

## When to use it

In every project that has secrets on disk, which is nearly all of them.

## Trade-offs

It fails closed: if the hook input is empty or cannot be understood, the call is blocked rather
than allowed. It matches file names, not content, so it will not notice a secret pasted into an
ordinary file, and it can be fooled by a command that builds a path at runtime (for example
`cat $(echo .e)nv`). It is a guardrail against mistakes, not a sandbox. It is a plain bash script
using only `sed` and `tr`, so it adds a few milliseconds per call. A command that merely
mentions a secret file name, such as `grep -r .env docs/`, is blocked too.

## Requires

- `bash`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/guard-sensitive.sh (created)
- .claude/settings.json (merged: existing entries are kept)
