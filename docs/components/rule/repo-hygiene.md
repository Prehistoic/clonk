# rule/repo-hygiene

> A few always-true repository invariants

[Back to the component catalog](../README.md)

## What it does

Short rules loaded in every session: keep the changelog current and use Conventional Commits. It
points at the `security` and `testing` rules, which hold the secrets and test rules.

## When to use it

In any repository you want kept tidy. The long procedure lives in the `repo-scaffolding` skill;
this rule holds only the non-negotiables.

## Trade-offs

Rules load into every session, so this one is deliberately a handful of lines.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/rules/repo-hygiene.md (created)
