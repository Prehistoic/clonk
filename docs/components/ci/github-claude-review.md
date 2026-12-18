# ci/github-claude-review

> GitHub Actions: a Claude review comment on every pull request

[Back to the component catalog](../README.md)

## What it does

Adds .github/workflows/claude-review.yml, which runs Claude Code on each pull request from the
same repository and posts a review. The action is pinned to a commit SHA. The prompt tells Claude
to treat the pull request text as untrusted.

## When to use it

When you want an automated second review on every pull request, before a human looks.

## Trade-offs

It needs an ANTHROPIC_API_KEY repository secret and costs API usage on every push to a pull
request. The key is exposed to the workflow, so do not allow it on repositories where untrusted
contributors can edit workflow files in same-repository branches. Fork pull requests are skipped.
GitHub only: there is no GitLab equivalent yet.

## Requires

- `ANTHROPIC_API_KEY repository secret`
- `GitHub Actions`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- .github/workflows/claude-review.yml (created)
