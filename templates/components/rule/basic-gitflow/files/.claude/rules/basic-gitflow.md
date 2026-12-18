# Branching

- Work on `feature/<topic>` branches. Never commit directly to `main`.
- Feature branches start from `main` and merge back into it by pull request.
- `main` is always releasable. Releases are tags on `main`.
- Before opening the pull request, run the `code-simplifier` agent on the branch's changes against
  `main`, apply the findings worth keeping, and commit them as their own small commit. (Claude
  Code's `/simplify` does a similar review where it is available.)
- Check the current branch with `git branch --show-current` before committing.
