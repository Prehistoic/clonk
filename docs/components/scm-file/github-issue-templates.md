# scm-file/github-issue-templates

> Bug report and feature request issue forms

[Back to the component catalog](../README.md)

## What it does

Adds .github/ISSUE_TEMPLATE/ with a bug report form, a feature request form and a config that
still allows blank issues.

## When to use it

In any GitHub repository that accepts issues from people other than the maintainers.

## Trade-offs

The forms are plain and carry no branding. Required fields make reporters give a reproduction, at
the cost of a little friction for quick reports.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .github/ISSUE_TEMPLATE/bug.yml (created)
- .github/ISSUE_TEMPLATE/config.yml (created)
- .github/ISSUE_TEMPLATE/feature.yml (created)
