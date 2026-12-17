# stack/python

> Python toolchain: lint, format, type check, tests and security scanners

## What it does

Declares the tools Claude and your CI use for Python projects and wires them in:

- ruff (lint): Fast linter covering most of flake8, isort and pyupgrade.
- ruff-format (format): Formats code with ruff.
- mypy (typecheck): Static type checker.
- pytest (test): Test runner.
- bandit (sast): Finds common security problems in Python code.
- pip-audit (deps-audit): Checks installed dependencies against known vulnerabilities.
- betterleaks (secrets): Scans files and git history for committed secrets.

Adds `.claude/toolchain/python.tsv` (read by `.claude/hooks/run-tool.sh`), a short Commands section in CLAUDE.md, and permission rules that allow exactly these commands. Installing it also installs the `hook/run-tool` wrapper.

## When to use it

In a Python project. Without it Claude guesses which linter or test runner to use, and nothing checks for vulnerable dependencies or committed secrets.

## Trade-offs

clonk never installs the tools itself: run `clonk tools` to see which are missing and how to install them. The permission rules allow only the exact commands listed here, so a tool you swap in needs its own rule. The security tools are required in the strict profile, so a missing one blocks there and only warns elsewhere.

## Requires

- `ruff`
- `ruff-format`
- `mypy`
- `pytest`
- `bandit`
- `pip-audit`
- `betterleaks`

## Included in presets

- minimal: not included
- default: not included
- custom: not included

## What it changes in your project

- .claude/settings.json (merged: existing entries are kept)
- .claude/toolchain/python.tsv (created)
- CLAUDE.md (a clonk-managed section is added or updated; the rest is untouched)
