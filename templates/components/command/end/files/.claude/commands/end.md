---
description: Wrap up the session and record lessons
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Read, Grep, Glob, Write(.claude/learnings/*)
---

Wrap up this session.

1. Run `git status` and `git diff --stat`. List anything uncommitted and anything half-finished.
2. Summarise what was done, what is left, and any decision that is not obvious from the diff.
3. If a feature is finished and has not been through the `code-simplifier` agent yet, remind the user
   to run it against the base branch before opening the pull request. Do not run it unasked.
4. If something surprised you or cost time, say so and offer to save it as a short lesson in
   `.claude/learnings/` (one file per lesson, a title and two or three lines). Ask before writing.
5. Do not commit, push or change any other file.
