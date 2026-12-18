# skill/docs-writer

> Write or update README, docs and docstrings from the code

[Back to the component catalog](../README.md)

## What it does

A procedure for writing or updating a README, documentation pages and docstrings by reading the
code first, keeping examples runnable and recording the change in the changelog when one exists.

## When to use it

When behaviour, commands or public interfaces changed and the documentation must follow, or when
documentation is missing.

## Trade-offs

Documentation generated from a quick read can be wrong. The skill makes Claude read the code and
run the examples, which takes longer. It does not need any host tool.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/docs-writer/SKILL.md (created)
