---
description: Start a session by reviewing the project state
allowed-tools: Bash(git status:*), Bash(git log:*), Bash(git branch:*), Read, Grep, Glob
---

Start a working session.

1. Run `git status`, `git branch --show-current` and `git log --oneline -10`.
2. Read `CLAUDE.md`, and every file in `.claude/learnings/` if the folder exists.
3. Summarise in a few lines: the current branch, uncommitted work, what the recent commits were
   about, and any lessons that apply.
4. Ask what the goal of this session is. Do not start changing files before it is clear.
