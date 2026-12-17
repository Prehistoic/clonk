# rule/repo-hygiene

> A few always-true repository invariants

## What it does

Short rules loaded in every session: never commit secrets, keep the changelog current, use
Conventional Commits, add tests with behaviour changes, and run the declared toolchain commands.

## When to use it

In any repository you want kept tidy. The long procedure lives in the `repo-scaffolding` skill;
this rule holds only the non-negotiables.

## Trade-offs

Rules load into every session, so this one is deliberately a handful of lines.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

- minimal: not included
- default: not included
- custom: included

## What it changes in your project

- .claude/rules/repo-hygiene.md (created)
