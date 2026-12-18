# stack/typescript

> TypeScript toolchain: lint, format, type check, tests and security scanners

[Back to the component catalog](../README.md)

## What it does

Declares the tools Claude and your CI use for TypeScript projects and wires them in:

- eslint (lint): Linter for JavaScript and TypeScript, including security rules.
- typescript-eslint (lint): Lets ESLint read TypeScript and adds TypeScript-aware rules.
- prettier (format): Opinionated code formatter.
- tsc (typecheck): The TypeScript compiler, used only to check types.
- vitest (test): Test runner.
- eslint-plugin-security (sast): ESLint rules that flag risky patterns such as eval and unsafe regexes.
- npm-audit (deps-audit): Checks dependencies against the npm advisory database.
- betterleaks (secrets): Scans files and git history for committed secrets.

Adds `.claude/toolchain/typescript.tsv` (read by `.claude/hooks/run-tool.sh`), a short Commands section in CLAUDE.md, permission rules that allow exactly these commands. Installing it also installs the `hook/run-tool` wrapper. It also adds `.claude/rules/typescript.md`, a short always-loaded rule file with TypeScript conventions.

It adds a starting configuration for the tools: `.prettierignore`, `.prettierrc.json`, `eslint.config.js`, `tsconfig.json`. A file you already have is never replaced unless you say so.

## When to use it

In a TypeScript project. Without it Claude guesses which linter or test runner to use, and nothing checks for vulnerable dependencies or committed secrets.

## Trade-offs

At the end of `clonk init` it offers to install the missing tools that have an install command (default yes); `clonk doctor` shows which are missing and how to install them. The permission rules allow only the exact commands listed here, so a tool you swap in needs its own rule.

## Requires

- `eslint`
- `typescript-eslint`
- `prettier`
- `tsc`
- `vitest`
- `eslint-plugin-security`
- `npm-audit`
- `betterleaks`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .claude/rules/typescript.md (created)
- .claude/settings.json (merged: existing entries are kept)
- .claude/toolchain/typescript.tsv (created)
- .prettierignore (created)
- .prettierrc.json (created)
- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
- eslint.config.js (created)
- tsconfig.json (created)
