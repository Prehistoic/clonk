---
name: security-review
description: 'Review changes for security problems and run the stack scanners'
---

# Security review

1. Find the change: `git diff` against the base branch.
2. Run the scanners through the wrapper when it exists: `.claude/hooks/run-tool.sh sast`,
   `deps-audit` and `secrets`. A "SECURITY TOOL MISSING" warning means nothing was checked; say so.
3. Read the diff for: unvalidated input reaching a shell, query, path or template; secrets or
   tokens in code; authentication or authorisation gaps; unsafe deserialisation; overly broad
   permissions; new dependencies and their maintenance and advisories.
4. Triage each scanner finding: real, false positive (say why), or needs a human decision.
5. Report by severity with file and line and a concrete fix. Do not edit files unless asked.
