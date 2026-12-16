#!/usr/bin/env bash
# UserPromptSubmit hook: adds a routing hint to the context when the prompt matches a keyword.
# Installed by clonk. Output on stdout is added to the conversation; it never blocks.
set -u

flat="$(cat | tr '\n\r\t' '   ')"
prompt="$(printf '%s' "$flat" | sed -nE 's/.*"prompt" *: *"(([^"\\]|\\.)*)".*/\1/p' | head -n 1)"
[ -n "$prompt" ] || exit 0
lower="$(printf '%s' "$prompt" | tr '[:upper:]' '[:lower:]')"

hint() { printf 'clonk routing hint: %s\n' "$1"; }

if printf '%s' "$lower" | grep -Eq 'failing tests?|tests? (are |is |keeps? )?(fail|broke)|test failure'; then
  hint "the test-runner agent can run the tests and explain the failures."
elif printf '%s' "$lower" | grep -Eq 'refactor|redesign|rewrite|migrate'; then
  hint "this looks like a large change: consider /plan first, then the plan-reviewer agent."
elif printf '%s' "$lower" | grep -Eq 'security|vulnerab|secret|credential'; then
  hint "the security-review skill covers a security review and the scanners."
elif printf '%s' "$lower" | grep -Eq 'new (project|repo)|scaffold|set ?up (the )?repo'; then
  hint "the repo-scaffolding skill (or /scaffold) covers repository structure."
fi
exit 0
