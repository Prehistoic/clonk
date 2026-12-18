# rule/gitflow

> Feature, release and main branches with versioned releases

[Back to the component catalog](../README.md)

## What it does

Describes the branch model feature/* to release/x.y.z to main: features branch from the next
release branch and merge back by pull request, the release branch carries the version, and main
only receives release branches. A release is created when a release branch merges into main.
Before a feature's pull request, the `code-simplifier` agent is run against the release branch and
its worthwhile findings are committed on their own. The
simpler alternative, feature/* straight to main, is `rule/basic-gitflow`; clonk installs the one
that matches the git flow chosen at init.

## When to use it

For projects with versioned releases and a team that wants predictable release branches.

## Trade-offs

This flow is heavy for small projects or continuous deployment; choose the feature to main flow
there. The rule only guides
Claude: enforce the model with branch protection and a CI check on your host.

## Requires

Nothing beyond Claude Code itself.

## Git flow

Specific to the feature to release to main git flow: `clonk init` only installs or offers it for that choice.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/rules/gitflow.md (created)
