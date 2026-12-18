# stack/go

> Go toolchain: lint, format, type check, tests and security scanners

[Back to the component catalog](../README.md)

## What it does

Declares the tools Claude and your CI use for Go projects and wires them in:

- golangci-lint (lint): Runs many Go linters in one pass.
- gofmt (format): The standard Go formatter.
- go-vet (typecheck): Compiles and vets the code.
- go-test (test): Runs the tests.
- gosec (sast): Finds security problems in Go code.
- govulncheck (deps-audit): Reports known vulnerabilities in the code paths you actually call.
- betterleaks (secrets): Scans files and git history for committed secrets.

Adds `.claude/toolchain/go.tsv` (read by `.claude/hooks/run-tool.sh`), a short Commands section in CLAUDE.md, permission rules that allow exactly these commands. Installing it also installs the `hook/run-tool` wrapper. It also adds `.claude/rules/go.md`, a short always-loaded rule file with Go conventions.

It adds a starting configuration for the tools: `.golangci.yml`. A file you already have is never replaced unless you say so.

## When to use it

In a Go project. Without it Claude guesses which linter or test runner to use, and nothing checks for vulnerable dependencies or committed secrets.

## Trade-offs

At the end of `clonk init` it offers to install the missing tools that have an install command (default yes); `clonk doctor` shows which are missing and how to install them. The permission rules allow only the exact commands listed here, so a tool you swap in needs its own rule.

## Requires

- `golangci-lint`
- `gofmt`
- `go-vet`
- `go-test`
- `gosec`
- `govulncheck`
- `betterleaks`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .claude/rules/go.md (created)
- .claude/settings.json (merged: existing entries are kept)
- .claude/toolchain/go.tsv (created)
- .golangci.yml (created)
- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
