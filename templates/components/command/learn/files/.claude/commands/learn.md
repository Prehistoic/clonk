---
description: Save a short lesson for future sessions
argument-hint: [the lesson]
allowed-tools: Write(.claude/learnings/*), Read, Glob
---

Save this lesson: $ARGUMENTS

Write one file in `.claude/learnings/` named after the topic (lower-case, hyphens). Contents: a
one-line title, what happened, and what to do next time, in at most five lines. If a lesson on the
same topic exists, update it instead of adding another. Never include secrets or personal data.
