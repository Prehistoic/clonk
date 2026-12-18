# rule/basic-gitflow

> Feature branches merged straight into main

[Back to the component catalog](../README.md)

## What it does

Describes the simplest branch model, feature/* to main: every change is made on a short-lived
`feature/<topic>` branch that starts from `main` and merges back into it by pull request (or merge
request). `main` is always releasable and is only changed through those merges. Releases are tags
on `main`. Before a pull request, the `code-simplifier` agent is run on the branch and its
worthwhile findings are committed on their own. The alternative model, with a release branch in between, is `rule/gitflow`; clonk
installs the one that matches the git flow chosen at init.

## When to use it

For most projects: small teams, continuous delivery, or releases that are simply a tag on main.

## Trade-offs

There is no staging branch for a release, so everything merged into main must be ready to ship;
use `rule/gitflow` if you need to stabilise a release before it reaches main. The rule only
guides Claude: enforce the model with branch protection on your host.

## Requires

Nothing beyond Claude Code itself.

## Git flow

Specific to the feature to main git flow: `clonk init` only installs or offers it for that choice.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/rules/basic-gitflow.md (created)
