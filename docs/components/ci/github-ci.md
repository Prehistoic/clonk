# ci/github-ci

> GitHub Actions: lint, types, tests, static analysis, dependency audit and secrets scan

[Back to the component catalog](../README.md)

## What it does

Adds .github/workflows/ci.yml, which runs on every pull request and on pushes to main and
release/** branches (the latter matter only for the feature to release to main git flow). It sets up
the language it finds (Python, Node.js, Go or Rust), installs dependencies, installs betterleaks
from a pinned, checksum-verified release, then runs each check through .claude/hooks/run-tool.sh.
Third-party actions are pinned to commit SHAs.

## When to use it

In a GitHub repository with a stack toolchain installed, to check every pull request the same way
Claude checks its own work.

## Trade-offs

A missing security tool only warns and does not fail the build, so make sure your dev
dependencies include them (see `clonk doctor`). The Go and Rust tool installs are not pinned to exact versions; pin them
once you decide which to trust. It assumes uv for Python and npm for Node.js. Pinned actions need
updating by hand.

## Requires

- `hook/run-tool`
- `a stack toolchain (stack/<name>)`
- `GitHub Actions`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .github/workflows/ci.yml (created)
