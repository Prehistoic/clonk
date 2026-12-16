#!/usr/bin/env bash
# PreToolUse hook for Bash: before Claude runs `git commit`, runs the project's security checks.
# Installed by clonk. Exit 2 blocks the commit and shows the findings to Claude.
#
# What runs depends on the profile in .clonk/config.json (or CLONK_PROFILE):
#   minimal   nothing
#   standard  secrets scan
#   strict    secrets scan, static security analysis and dependency audit
# The checks go through .claude/hooks/run-tool.sh, so a missing tool is handled the same way
# everywhere: warned about, and blocking only in the strict profile.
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
profile="${CLONK_PROFILE:-}"
if [ -z "$profile" ] && [ -f "$root/.clonk/config.json" ]; then
  profile="$(sed -nE 's/.*"profile": *"([^"]*)".*/\1/p' "$root/.clonk/config.json" | head -n 1)"
fi
profile="${profile:-standard}"

case "$profile" in
  minimal) exit 0 ;;
  strict) roles="secrets sast deps-audit" ;;
  *) roles="secrets" ;;
esac

runner="$root/.claude/hooks/run-tool.sh"
if [ ! -x "$runner" ]; then
  echo "clonk: $runner is missing, so the commit was not checked. Run 'clonk doctor'." >&2
  [ "$profile" = "strict" ] && exit 2
  exit 0
fi

for role in $roles; do
  if ! "$runner" "$role" >&2; then
    echo "clonk: the $role check did not pass, so the commit was blocked. Fix the findings, then commit again." >&2
    exit 2
  fi
done
exit 0
