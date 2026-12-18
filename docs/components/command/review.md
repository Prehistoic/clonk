# command/review

> Review the current changes for correctness, security and clarity

[Back to the component catalog](../README.md)

## What it does

Adds the `/review` slash command. Claude reads the diff of your current branch against its base
branch and reviews it for bugs, security problems, missing tests and unclear code. It reports
findings ordered by severity with file and line references, and does not modify any file.

## When to use it

Before opening a pull request or merge request, or after a larger change, when you want a second
pair of eyes on the diff. You can pass a path or a focus area, for example `/review src/api`
or `/review error handling`.

## Trade-offs

A review costs tokens in proportion to the size of the diff, so very large diffs are better
reviewed in pieces. The command only reads: it uses `git diff`, `git status` and `git log`,
plus file reading and searching, and cannot edit files or run your code.

## Requires

- `git`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | ✓ |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/commands/review.md (created)
