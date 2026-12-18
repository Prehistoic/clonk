# mcp/playwright

> Browser automation for Claude (Playwright)

[Back to the component catalog](../README.md)

## What it does

Adds an entry to .mcp.json that starts the Playwright MCP server (@playwright/mcp, pinned to an
exact version) with npx. Claude can then drive a real browser: navigate, click, fill forms and
take screenshots to test and inspect web apps.

## When to use it

When you build or debug a web app and want Claude to check it in a real browser. Opt-in only.

## Trade-offs

Heavy: npx downloads the package and Playwright downloads browser binaries on first use, which
takes time and disk space. Claude can browse any page it is pointed at and act on it, so use it on
trusted sites and be careful with logged-in sessions. Claude Code asks you to approve project MCP
servers before using them. The version is pinned; update it deliberately.

## Requires

- `node (npx)`
- `network access to download the package and the browser`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .mcp.json (merged: existing entries are kept)
