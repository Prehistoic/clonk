#!/usr/bin/env bash
# PreToolUse hook for Bash: before Claude runs `git commit`, runs the project's security checks.
# Installed by clonk. Exit 2 blocks the commit and shows the findings to Claude.
#
# It runs the secrets scan through .claude/hooks/run-tool.sh, so a missing tool is handled the
# same way everywhere: it warns and the commit goes ahead.
set -u

input="$(cat)"
flat="$(printf '%s' "$input" | tr '\n\r\t' '   ')"

tool="$(printf '%s' "$flat" | sed -nE 's/.*"tool_name" *: *"([^"]*)".*/\1/p' | head -n 1)"
[ "$tool" = "Bash" ] || exit 0

command="$(printf '%s' "$flat" | sed -nE 's/.*"command" *: *"(([^"\\]|\\.)*)".*/\1/p' | head -n 1)"
if ! printf '%s' "$command" | grep -Eq '(^|[;&|(]|[[:space:]])git([[:space:]]+(-[Cc][[:space:]]+[^[:space:]]+|-[^[:space:]]+))*[[:space:]]+commit([[:space:]]|$)'; then
  exit 0
fi

root="${CLAUDE_PROJECT_DIR:-$PWD}"
roles="secrets"

runner="$root/.claude/hooks/run-tool.sh"
if [ ! -x "$runner" ]; then
  echo "clonk: $runner is missing, so the commit was not checked. Run 'clonk doctor'." >&2
  exit 0
fi

for role in $roles; do
  if ! "$runner" "$role" >&2; then
    echo "clonk: the $role check did not pass, so the commit was blocked. Fix the findings, then commit again." >&2
    exit 2
  fi
done
exit 0
