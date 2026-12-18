# scm-file/github-codeowners

> A CODEOWNERS file, ready to fill in

[Back to the component catalog](../README.md)

## What it does

Adds .github/CODEOWNERS with commented examples. Code owners are requested for review
automatically, and branch protection can require their approval.

## When to use it

When you want specific people or teams to review changes to specific parts of the repository.

## Trade-offs

It does nothing until you replace the examples with real handles, because clonk cannot know who
owns what. Invalid handles are ignored by GitHub, so check the CODEOWNERS page on GitHub after
editing.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .github/CODEOWNERS (created)
