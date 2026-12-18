# skill/release

> Prepare a release: version bump, changelog, release commit and pull request

[Back to the component catalog](../README.md)

## What it does

A procedure for preparing a release that follows the repository's git flow. It bumps the version
in the stack's manifest, moves the changelog entries under the new version, makes the final
`chore: release <version>` commit (after offering the `code-simplifier` agent on changes that skipped it) and opens the pull request or merge request with `gh` or `glab`.

## When to use it

When a release branch or release-prep branch is ready and you want the version, changelog and
pull request prepared consistently.

## Trade-offs

It needs `gh` or `glab` installed and logged in. It never tags, pushes tags, merges or publishes
without your explicit confirmation, because CI and the merge do that. It reads the flow from
`.clonk/config.json` and falls back to asking you when that file is missing.

## Requires

- `gh or glab`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/release/SKILL.md (created)
