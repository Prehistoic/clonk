# stack/go

> Go toolchain: lint, format, type check, tests and security scanners

## What it does

Declares the tools Claude and your CI use for Go projects and wires them in:

- golangci-lint (lint): Runs many Go linters in one pass.
- gofmt (format): The standard Go formatter.
- go-vet (typecheck): Compiles and vets the code.
- go-test (test): Runs the tests.
- gosec (sast): Finds security problems in Go code.
- govulncheck (deps-audit): Reports known vulnerabilities in the code paths you actually call.
- betterleaks (secrets): Scans files and git history for committed secrets.

Adds `.claude/toolchain/go.tsv` (read by `.claude/hooks/run-tool.sh`), a short Commands section in CLAUDE.md, and permission rules that allow exactly these commands. Installing it also installs the `hook/run-tool` wrapper.

## When to use it

In a Go project. Without it Claude guesses which linter or test runner to use, and nothing checks for vulnerable dependencies or committed secrets.

## Trade-offs

clonk never installs the tools itself: run `clonk tools` to see which are missing and how to install them. The permission rules allow only the exact commands listed here, so a tool you swap in needs its own rule. The security tools are required in the strict profile, so a missing one blocks there and only warns elsewhere.

## Requires

- `golangci-lint`
- `gofmt`
- `go-vet`
- `go-test`
- `gosec`
- `govulncheck`
- `betterleaks`

## Included in presets

- minimal: not included
- default: not included
- custom: not included

## What it changes in your project

- .claude/settings.json (merged: existing entries are kept)
- .claude/toolchain/go.tsv (created)
- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
