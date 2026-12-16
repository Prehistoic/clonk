# Git flow and releases

Branches: `feature/*` merge into `release/<version>`, and only `release/<version>` merges into
`main`. A merge to `main` creates the release.

## Making a change

1. Branch from the current `release/<version>`: `git switch -c feature/<topic>`.
2. Commit in the Conventional Commits format, one concern per commit, with tests.
3. Open a pull request into `release/<version>`; CI must pass; merge with a merge commit.

## Cutting a release

1. On `release/<version>`, make the last commit: bump the version in `package.json` (and the lock
   file) and move the `Unreleased` changelog entries under `## [<version>] - <date>`.
2. Open a pull request from `release/<version>` into `main`. The branch policy check requires the
   branch name, `package.json` and the changelog to agree.
3. Merge it. `release.yml` tags `v<version>`, builds the tarball and checksums, creates a **draft**
   release with the changelog section as notes, uploads the assets, and publishes last. Re-running
   it is safe; a failure leaves a draft that the installer and update check never see.
4. Cut the next `release/<next-version>` branch from `main`.

## Repository settings to apply by hand

Branch protection on `main` (pull request required, CI green) and on `release/*` is a repository
setting, not code: apply it in the repository settings.
