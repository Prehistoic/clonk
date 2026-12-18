# repo-file/pre-commit

> A pre-commit configuration that runs the secrets scan and linter

[Back to the component catalog](../README.md)

## What it does

Adds .pre-commit-config.yaml with local hooks that call .claude/hooks/run-tool.sh for the secrets
scan and the linter, so commits made by hand are checked the same way as commits made by Claude.

## When to use it

When people commit from their own terminals as well as through Claude, and you want secrets caught
before they enter history.

## Trade-offs

Each person must install pre-commit and run `pre-commit install` once. The hooks use no external
repositories, so there is nothing extra to pin or trust, but they need the stack toolchain and the
hook/run-tool wrapper. A missing security tool only warns.

## Requires

- `pre-commit`
- `hook/run-tool`
- `a stack toolchain (stack/<name>)`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .pre-commit-config.yaml (created)
