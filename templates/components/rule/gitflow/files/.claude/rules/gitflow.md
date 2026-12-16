# Branching

- Work on `feature/<topic>` branches. Never commit directly to `main` or a `release/*` branch.
- Feature branches start from the next `release/<version>` branch and merge back into it by pull
  request.
- The `release/<version>` branch name carries the version. Its last commit bumps the version in
  the project manifest and moves the `Unreleased` changelog entries under that version.
- `main` only receives merges from `release/*` branches. A release is created when that merge lands.
- Check the current branch with `git branch --show-current` before committing.
