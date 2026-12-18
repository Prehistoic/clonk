# repo-file/renovate

> Renovate dependency updates, targeting the default branch

[Back to the component catalog](../README.md)

## What it does

Adds renovate.json, a host-neutral Renovate configuration for the feature to main git flow.
Renovate opens its pull requests against the default branch. It extends `config:recommended` and
pins GitHub Actions to commit digests, detects the ecosystems in the repository on its own, uses
`chore(deps):` semantic commit messages, waits 7 days after a release before proposing it,
groups minor and patch updates, pins ranges, refreshes lock files monthly and runs on Mondays
before 6am. Security updates are not scheduled. The file holds no token or secret.

## When to use it

In a project that follows the feature to main flow and wants automated dependency updates.
Choose `repo-file/renovate-release` instead for the feature to release to main flow; clonk
offers only the one that matches the git flow chosen at init.

## Trade-offs

Renovate only runs once it is enabled for the repository. On GitHub install the Renovate app; on
GitLab there is no hosted app, so run Renovate yourself (for example in a scheduled pipeline or a
self-hosted runner) and give it a masked RENOVATE_TOKEN CI/CD variable. Never write a token into
renovate.json or any other file. Pinning ranges and the update volume mean more pull requests to
review; lower prConcurrentLimit or widen the schedule if that is too much.

## Requires

- `A Renovate installation (GitHub app or a self-hosted runner)`

## Git flow

Specific to the feature to main git flow: `clonk init` only installs or offers it for that choice.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- renovate.json (created)
