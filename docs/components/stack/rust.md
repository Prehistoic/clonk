# stack/rust

> Rust toolchain: lint, format, type check, tests and security scanners

[Back to the component catalog](../README.md)

## What it does

Declares the tools Claude and your CI use for Rust projects and wires them in:

- clippy (lint): The Rust linter, including security-relevant lints.
- rustfmt (format): The standard Rust formatter.
- cargo-check (typecheck): Type-checks without producing binaries.
- cargo-test (test): Runs the tests.
- cargo-audit (deps-audit): Checks Cargo.lock against the RustSec advisory database.
- betterleaks (secrets): Scans files and git history for committed secrets.

Adds `.claude/toolchain/rust.tsv` (read by `.claude/hooks/run-tool.sh`), a short Commands section in CLAUDE.md, permission rules that allow exactly these commands. Installing it also installs the `hook/run-tool` wrapper. It also adds `.claude/rules/rust.md`, a short always-loaded rule file with Rust conventions.

It adds a starting configuration for the tools: `clippy.toml`, `rust-toolchain.toml`, `rustfmt.toml`. A file you already have is never replaced unless you say so.

## When to use it

In a Rust project. Without it Claude guesses which linter or test runner to use, and nothing checks for vulnerable dependencies or committed secrets.

## Trade-offs

At the end of `clonk init` it offers to install the missing tools that have an install command (default yes); `clonk doctor` shows which are missing and how to install them. The permission rules allow only the exact commands listed here, so a tool you swap in needs its own rule.

## Requires

- `clippy`
- `rustfmt`
- `cargo-check`
- `cargo-test`
- `cargo-audit`
- `betterleaks`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .claude/rules/rust.md (created)
- .claude/settings.json (merged: existing entries are kept)
- .claude/toolchain/rust.tsv (created)
- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
- clippy.toml (created)
- rust-toolchain.toml (created)
- rustfmt.toml (created)
