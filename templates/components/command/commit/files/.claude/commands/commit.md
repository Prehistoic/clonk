---
description: Commit the current changes in focused Conventional Commits
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git add:*), Bash(git commit:*)
---

Commit the current work.

1. Run `git status` and `git diff` to see everything that changed. Look at `git log --oneline -5`
   to match the project's message style.
2. If the changes mix several concerns, split them into separate commits, one concern each.
3. For each commit, stage only its files by name (never `git add -A`), and write a message in the
   form `type: short imperative summary`, with a body only when the why is not obvious.
4. Never add `Co-Authored-By` lines or mention tools in the message. Do not push. Do not amend or
   rewrite existing commits.
5. Never stage files that look like secrets (`.env`, keys, credentials). Stop and say so if one
   shows up.
