---
name: release
description: 'Prepare a release: version bump, changelog, release commit and pull request'
---

# Release

Read `gitFlow` and `scm` from `.clonk/config.json`. If the file or a key is missing, ask which flow
and host this repository uses. Use `gh` (GitHub) or `glab` (GitLab), whichever matches this repo.

## Before you start

- The working tree must be clean (`git status`). Stop and report if it is not.
- Never skip hooks (no `--no-verify`). Never tag, push tags, merge or publish unless the user
  explicitly confirms that exact step; CI and the merge do that.
- Features should already have been through the `code-simplifier` agent before they were merged. If
  the release branch carries changes that were not, offer to run it against the previous release
  (or `main`) now, and apply only what the user accepts, as its own commit.
- Ask for the version if it is not clear. Follow semantic versioning and the existing history.

## Flow `release` (feature, then release branch, then main)

1. Check you are on the `release/<version>` branch. If not, stop and ask.
2. Run the project checks (lint, types, tests) and fix nothing outside the release scope.
3. Bump the version in the stack's manifest. Find it by reading the repository (package.json,
   pyproject.toml, Cargo.toml, a version file) instead of assuming one, and update every place that
   holds the same version.
4. If `CHANGELOG.md` exists, move the entries under `Unreleased` to a new
   `## [<version>] - <date>` heading (ISO date), leave an empty `Unreleased` section, and update
   the comparison links if the file has them. Skip this step when there is no changelog.
5. Make the last commit `chore: release <version>`.
6. Open the pull request from `release/<version>` into `main`: `gh pr create --base main` or
   `glab mr create --target-branch main`. Show the title and body and push only after the user
   confirms.

## Flow `main` (feature branches straight into main)

1. Create a release-prep branch off `main` (for example `chore/release-<version>`) and switch to
   it. Do not work on `main` directly.
2. Do steps 2 to 5 of the release flow above.
3. Open the pull request into `main` with `gh pr create` or `glab mr create`, after confirmation.

## After the pull request

Report the version, the commits and the pull request link. Remind the user that tagging and
publishing happen after the merge, through CI or on their explicit instruction.
