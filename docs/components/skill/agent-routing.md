# skill/agent-routing

> Which subagent or command to use for which kind of task

[Back to the component catalog](../README.md)

## What it does

A short routing table that tells Claude when to delegate to a subagent (plan-reviewer, code-
simplifier, build-validator, test-runner) and which slash command fits a task.

## When to use it

In projects that install the clonk agents and commands, so Claude picks the right helper without
being told.

## Trade-offs

It describes the components installed by clonk. If you remove an agent or command, remove its row
too.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | ✓ |

## What it changes in your project

- .claude/skills/agent-routing/SKILL.md (created)
