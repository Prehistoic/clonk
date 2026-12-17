---
description: Start a session by reviewing the project state
allowed-tools: Bash(git status:*), Bash(git log:*), Bash(git branch:*), Read, Grep, Glob
---

Start a working session.

The branch, uncommitted changes and recent commits are already in your context (the session-start
hook put them there). Do not run `git status`, `git branch` or `git log` again unless that
information is missing or you suspect it changed since the session began.

1. Read `CLAUDE.md`, and every file in `.claude/learnings/` if the folder exists.
2. Summarise in a few lines: the current branch, uncommitted work, what the recent commits were
   about, and any lessons that apply.
3. Ask what the goal of this session is. Do not start changing files before it is clear.
