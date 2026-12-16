---
description: Review the current changes for correctness, security and clarity
argument-hint: [path or focus area]
allowed-tools: Bash(git diff:*), Bash(git status:*), Bash(git log:*), Bash(git merge-base:*), Read, Grep, Glob
---

Review the changes on the current branch. Focus: $ARGUMENTS

1. Find what changed: run `git status` and `git diff` against the merge base with the default
   branch (`git merge-base HEAD origin/HEAD`, falling back to `main`). Include staged and unstaged
   changes.
2. Read the changed files in full where the diff alone is not enough to judge a change.
3. Review for, in this order:
   - **Correctness**: logic errors, unhandled edge cases, wrong assumptions, off-by-one errors.
   - **Security**: unvalidated input, injection, secrets or credentials in code, unsafe file or
     process handling, overly broad permissions.
   - **Error handling**: swallowed exceptions, missing validation at boundaries.
   - **Tests**: behaviour changes without a test, tests that cannot fail.
   - **Clarity**: confusing names, dead code, unrelated changes mixed into the diff.
4. Report findings ordered by severity. For each one give the file and line, what is wrong, and a
   concrete suggestion. Say clearly when you found nothing in a category rather than padding.

Do not edit any file. Only report.
