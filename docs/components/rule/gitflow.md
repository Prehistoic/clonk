# rule/gitflow

> Feature, release and main branches with versioned releases

## What it does

Describes the branch model feature/* to release/x.y.z to main: features branch from the next
release branch and merge back by pull request, the release branch carries the version, and main
only receives release branches.

## When to use it

For projects with versioned releases and a team that wants predictable release branches.

## Trade-offs

Gitflow is heavy for small projects or continuous deployment; skip it there. The rule only guides
Claude: enforce the model with branch protection and a CI check on your host.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

- minimal: not included
- default: not included
- custom: included

## What it changes in your project

- .claude/rules/gitflow.md (created)
