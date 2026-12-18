---
name: docs-writer
description: 'Write or update README, docs and docstrings from the code'
---

# Docs writer

1. Decide the scope: which README, docs pages or docstrings are affected. Use `git diff` against
   the base branch when documenting a change.
2. Read the code first: entry points, public functions, command-line options, configuration keys
   and their defaults. Document what the code does, not what you assume it does.
3. Follow the existing structure, tone and formatting of the repository's docs. Do not reorganise
   documents that are not part of the task.
4. Keep examples runnable. Run each command or snippet you add, or check it against the code, and
   fix the text rather than leaving an example you have not verified.
5. Write docstrings in the language's convention. Describe purpose, parameters, return values and
   errors; do not restate the code line by line.
6. If `CHANGELOG.md` exists, add a line under `Unreleased` for user-visible documentation or
   behaviour changes. Skip this when there is no changelog.
7. Never include secrets, tokens or real credentials in examples; use clearly fake placeholders.
8. Summarise which files changed and which examples you ran.
