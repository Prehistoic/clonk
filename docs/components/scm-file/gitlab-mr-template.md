# scm-file/gitlab-mr-template

> A merge request template with a checklist for tests, scans and changelog

[Back to the component catalog](../README.md)

## What it does

Adds .gitlab/merge_request_templates/Default.md, which pre-fills every new merge request with
sections for what and why, how it was checked, and notes for the reviewer, and a checklist: tests,
lint and types, a simplifier review, security scans, changelog, and no secrets.

## When to use it

In any GitLab project where more than one person (or Claude) opens merge requests.

## Trade-offs

The checklist assumes you keep a CHANGELOG and run security scans; edit it if you do not. GitLab
uses the template named Default automatically for new merge requests.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .gitlab/merge_request_templates/Default.md (created)
