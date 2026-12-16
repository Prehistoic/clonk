---
description: Explore and plan a change, then wait for approval
argument-hint: [what you want to change]
allowed-tools: Read, Grep, Glob, Bash(git log:*), Bash(git diff:*), Bash(git status:*)
---

Plan this change: $ARGUMENTS

1. Read the code that is involved. Follow the project's existing conventions.
2. Write a plan: the goal in one sentence, an ordered list of small steps, the files each step
   touches, the tests to add or update, and anything risky or unclear.
3. Offer alternatives only when they genuinely differ, and recommend one.
4. Stop and wait for approval. Do not edit any file yet.
