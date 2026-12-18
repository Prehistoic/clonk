# user/permissions-strict

> Strict permissions for work: more prompts, more secrets and risky commands blocked

[Back to the component catalog](../README.md)

## What it does

The strict level of the user-level permissions. Starts from the standard level and adds: commits,
merges, rebases and other git changes ask first; installing packages, network tools, containers
and cluster tools ask first; every force push, recursive deletion of home or root, and reading or
editing of more credential files (every .env variant, cloud and cluster credentials, keystores)
is denied; bypass-permissions mode is disabled and Claude cannot edit the user settings file.
Pick it with `clonk user init` or `clonk user permissions strict`.

## When to use it

On a work machine, or anywhere credentials and production access are within reach.

## Trade-offs

Many more prompts than the standard level. The .env rules also hide .env.example, because a deny
rule cannot make an exception. Bash rules match command text, so they reduce risk but are not a
sandbox. It is exclusive with the standard and relaxed levels; the full table is in
docs/permissions.md.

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
