# ci/github-branch-policy

> GitHub Actions: pull requests into main must come from release/<version>

[Back to the component catalog](../README.md)

## What it does

Adds .github/workflows/branch-policy.yml and .github/scripts/check-branch-policy.sh, which fail a
pull request into main unless its branch is named release/<version> (a semantic version). When
the project has a package.json, its version must equal the branch version; when it has a
CHANGELOG.md, the file must contain a `## [<version>]` section. Each of those two checks is
skipped when its file is absent. This enforces the feature to release to main git flow.

## When to use it

In a GitHub repository that follows the feature to release to main flow, to stop anything but a
release branch from reaching main.

## Trade-offs

Offered only for that flow on GitHub; there is no GitLab version yet. The workflow is a check, not
a block: mark it as required in the branch protection rules of main for it to be enforced. The
version check reads package.json with Node.js, which GitHub-hosted runners include; other
manifests are not checked. The changelog heading format `## [<version>]` is the Keep a Changelog
one.

## Requires

- `GitHub Actions`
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

- .github/scripts/check-branch-policy.sh (created)
- .github/workflows/branch-policy.yml (created)
