# user/privacy

> Turn off telemetry, error reporting and other non-essential traffic

[Back to the component catalog](../README.md)

## What it does

Sets three environment variables in the env block of ~/.claude/settings.json:
DISABLE_TELEMETRY, DISABLE_ERROR_REPORTING and CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, each to
"1". Claude Code then stops sending usage telemetry and error reports.

## When to use it

Once per machine, if you do not want Claude Code to send usage or error data from any project.

## Trade-offs

CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC also disables update checks and similar traffic:
auto-updates, the /feedback command, release notes and feature-flag fetching, so some features
that depend on feature flags become unavailable. Anthropic then receives less data to find and fix
problems. Existing env entries in your settings.json are kept, and a value you already set for one
of these keys wins.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- settings.json (merged: existing entries are kept)
