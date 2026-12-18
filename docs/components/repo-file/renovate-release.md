# repo-file/renovate-release

> Renovate dependency updates, targeting release branches only

[Back to the component catalog](../README.md)

## What it does

Adds renovate.json, a host-neutral Renovate configuration for the feature to release to main git
flow. `baseBranchPatterns` limits Renovate to branches named release/<version>, so it opens pull
requests only against release branches and does nothing while none exists. The rest matches
`repo-file/renovate`: `config:recommended`, GitHub Actions pinned to digests, `chore(deps):`
commits, a 7 day minimum release age, grouped minor and patch updates, pinned ranges, monthly
lock file maintenance and a Monday morning schedule. The file holds no token or secret.

## When to use it

In a project that follows the feature to release to main flow and wants automated dependency
updates. clonk offers only the Renovate component that matches the git flow chosen at init.

## Trade-offs

Renovate always reads its configuration from the default branch and has no option to target only
the newest release branch, so every release branch that still exists matches. Delete release
branches after merging them into main, and on GitHub enable automatic deletion of head branches.
Renovate also has to be enabled: install the Renovate app on GitHub; GitLab has no hosted app, so
use a self-hosted runner with a masked RENOVATE_TOKEN CI/CD variable. Never write a token into
renovate.json or any other file.

## Requires

- `A Renovate installation (GitHub app or a self-hosted runner)`
- `git flow feature to release to main (rule/gitflow)`

## Git flow

Specific to the feature to release to main git flow: `clonk init` only installs or offers it for that choice.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- renovate.json (created)
