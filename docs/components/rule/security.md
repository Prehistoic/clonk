# rule/security

> Security rules loaded in every session

[Back to the component catalog](../README.md)

## What it does

Short security rules Claude follows in every session: secrets only from environment variables,
input validation at boundaries, safe queries and commands, no unsafe primitives, careful logging,
vetted dependencies, and running the security roles of the declared toolchain.

## When to use it

In any repository. It costs a few lines of context per session and keeps the basics in front of
Claude while it writes code.

## Trade-offs

A rule only guides Claude; it is not a control. Back it with the `secrets`, `sast` and
`deps-audit` tools (see the stack components) and with CI. Rules load into every session, so this
one is kept short.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/rules/security.md (created)
