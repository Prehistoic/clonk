# mcp/context7

> Up-to-date library documentation for Claude (Context7)

[Back to the component catalog](../README.md)

## What it does

Adds an entry to .mcp.json that starts the Context7 MCP server (@upstash/context7-mcp, pinned to
an exact version) with npx. Claude can then look up current documentation and examples for a
library instead of relying on what it remembers.

## When to use it

When you use fast-moving libraries and want Claude to read their current docs.

## Trade-offs

It contacts the Context7 service, sending the library names and queries Claude asks about (not
your code). No account or key is required for basic use. npx downloads the package on first use.
Claude Code asks you to approve project MCP servers before using them. The version is pinned;
update it deliberately.

## Requires

- `node (npx)`
- `network access to the Context7 service`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .mcp.json (merged: existing entries are kept)
