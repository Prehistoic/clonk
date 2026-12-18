# ci/gitlab-ci

> GitLab CI: lint, types, tests, static analysis, dependency audit and secrets scan

[Back to the component catalog](../README.md)

## What it does

Adds .gitlab-ci.yml with one job per language it finds (Python, Node.js, Go or Rust, chosen by
marker files). Each job installs dependencies and betterleaks from a pinned, checksum-verified
release, then runs every check through .claude/hooks/run-tool.sh. Pipelines run for merge requests and for
pushes to main and release/* branches (the latter matter only for the feature to release to main
git flow).

## When to use it

In a GitLab project with a stack toolchain installed.

## Trade-offs

A missing security tool only warns and does not fail the pipeline, so include the tools in your
dev dependencies (see `clonk doctor`). Images use floating major tags (python:3, node:lts, golang:1,
rust:1); pin them to digests for reproducible builds. The Go and Rust tool installs are not
pinned. It overwrites nothing without asking, but an existing .gitlab-ci.yml must be merged by
hand.

## Requires

- `hook/run-tool`
- `a stack toolchain (stack/<name>)`
- `GitLab CI`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .gitlab-ci.yml (created)
