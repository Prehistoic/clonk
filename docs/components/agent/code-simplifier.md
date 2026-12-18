# agent/code-simplifier

> Suggests simplifications for recently changed code

[Back to the component catalog](../README.md)

## What it does

A read-only subagent that reviews a branch against a base branch (main, or the release branch) from
four angles: reuse, simplification, efficiency and altitude. It reports each finding as file, line,
a one-line summary and the simpler form, and says when the code is already clean. The git flow
rules and the pull request template ask for it before a feature is merged.

## When to use it

When a feature works and its tests pass, as the last step before its pull request is opened.

## Trade-offs

It only suggests (it can read git history but not write); you or Claude apply the changes. It can miss context that is outside the diff.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/agents/code-simplifier.md (created)
