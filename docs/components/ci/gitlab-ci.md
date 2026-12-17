# ci/gitlab-ci

> GitLab CI: lint, types, tests, static analysis, dependency audit and secrets scan

## What it does

Adds .gitlab-ci.yml with one job per language it finds (Python, Node.js, Go or Rust, chosen by
marker files). Each job installs dependencies and betterleaks from a pinned, checksum-verified
release, then runs every check through .claude/hooks/run-tool.sh in the strict profile.

## When to use it

In a GitLab project with a stack toolchain installed.

## Trade-offs

Strict means a missing security tool fails the pipeline, so include the tools in your dev
dependencies (see `clonk tools`). Images use floating major tags (python:3, node:lts, golang:1,
rust:1); pin them to digests for reproducible builds. The Go and Rust tool installs are not
pinned. It overwrites nothing without asking, but an existing .gitlab-ci.yml must be merged by
hand.

## Requires

- `hook/run-tool`
- `a stack toolchain (stack/<name>)`
- `GitLab CI`

## Included in presets

- minimal: not included
- default: not included
- custom: included

## What it changes in your project

- .gitlab-ci.yml (created)
