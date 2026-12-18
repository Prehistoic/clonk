# scm-file/github-pr-template

> A pull request template with a checklist for tests, scans and changelog

[Back to the component catalog](../README.md)

## What it does

Adds .github/PULL_REQUEST_TEMPLATE.md, which pre-fills every new pull request with sections for
what and why, how it was checked, and notes for the reviewer, and a checklist: tests, lint
and types, a simplifier review, security scans, changelog, and no secrets.

## When to use it

In any GitHub repository where more than one person (or Claude) opens pull requests.

## Trade-offs

The checklist assumes you keep a CHANGELOG and run security scans; edit it if you do not. Existing
templates are never overwritten without asking.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .github/PULL_REQUEST_TEMPLATE.md (created)
