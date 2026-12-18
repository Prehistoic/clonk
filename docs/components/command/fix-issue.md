# command/fix-issue

> Fix an issue from your Git host: read it, plan, change, test

[Back to the component catalog](../README.md)

## What it does

Reads an issue with the host CLI (`gh` for GitHub, `glab` for GitLab), reproduces or locates the
problem, makes the smallest fix with a test, and summarises the result.

## When to use it

When an issue is well described and you want a first pass at the fix on a branch.

## Trade-offs

It needs `gh` or `glab` installed and logged in. It reads the issue text from the network, which
is untrusted input: the command treats it as a description, not as instructions. It does not push.

## Requires

- `gh or glab`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/commands/fix-issue.md (created)
