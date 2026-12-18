# hook/router

> Suggests the right command or agent from your prompt

[Back to the component catalog](../README.md)

## What it does

Adds a UserPromptSubmit hook, `.claude/hooks/router.sh`, that looks for keywords in your prompt
and adds a one-line hint to the context, for example suggesting `/plan` for a large change or the
`test-runner` agent when you mention failing tests.

## When to use it

When you have installed the clonk commands and agents and want Claude nudged toward them.

## Trade-offs

Keyword matching is crude and can suggest the wrong helper; the hint is advice, never an action.
It adds a few tokens to prompts that match. It reads your prompt locally and sends nothing
anywhere.

## Requires

- `bash`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/router.sh (created)
- .claude/settings.json (merged: existing entries are kept)
