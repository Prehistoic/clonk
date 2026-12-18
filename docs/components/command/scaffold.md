# command/scaffold

> Set up or improve the structure of this repository

[Back to the component catalog](../README.md)

## What it does

Invokes the `repo-scaffolding` skill with the detected stack: README, CHANGELOG, LICENSE,
.gitignore, tests, CI and security tooling, using the commands declared in the toolchain.

## When to use it

When you create a new repository, or an existing one is missing the basics.

## Trade-offs

It can create many files, so it lists what it plans to add and waits for your go-ahead. It relies
on the `repo-scaffolding` skill being installed.

## Requires

- `skill/repo-scaffolding`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/commands/scaffold.md (created)
