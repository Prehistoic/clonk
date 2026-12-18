# mcp/sequential-thinking

> Step-by-step reasoning tool for complex problems (Sequential Thinking)

[Back to the component catalog](../README.md)

## What it does

Adds an entry to .mcp.json that starts the Sequential Thinking MCP server
(@modelcontextprotocol/server-sequential-thinking, pinned to an exact version) with npx. Claude
gets a tool for working through a complex problem as a series of structured, revisable thoughts.

## When to use it

When you want Claude to break down hard design or debugging problems into explicit steps.

## Trade-offs

The server runs locally and needs no account, key or environment variable; it keeps the thoughts
in memory only. Using it makes Claude spend more tokens on reasoning. npx downloads the package
on first use. Claude Code asks you to approve project MCP servers before using them. The version
is pinned; update it deliberately.

## Requires

- `node (npx)`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .mcp.json (merged: existing entries are kept)
