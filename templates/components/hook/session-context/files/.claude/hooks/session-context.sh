#!/usr/bin/env bash
# SessionStart hook: puts the project state in Claude's context (whatever it prints on stdout).
# Installed by clonk. Prints the git branch, a count of uncommitted changes with the first few
# files, the last 5 commits, and the clonk preset and stack. It only reads, always exits 0, and
# prints nothing outside a git repository.
set -u

root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

branch="$(git branch --show-current 2>/dev/null)"
[ -n "$branch" ] || branch="(detached at $(git rev-parse --short HEAD 2>/dev/null || echo unknown))"
echo "Project state at session start"
echo "Branch: $branch"

status="$(git status --short 2>/dev/null)"
if [ -z "$status" ]; then
  echo "Uncommitted changes: none"
else
  count="$(printf '%s\n' "$status" | wc -l | tr -d ' ')"
  echo "Uncommitted changes: $count file(s)"
  printf '%s\n' "$status" | head -n 10 | sed 's/^/  /'
  [ "$count" -le 10 ] || echo "  ... and $((count - 10)) more"
fi

log="$(git log --oneline -5 2>/dev/null)"
if [ -n "$log" ]; then
  echo "Last commits:"
  printf '%s\n' "$log" | sed 's/^/  /'
fi

config=".clonk/config.json"
if [ -f "$config" ]; then
  flat="$(tr '\n\r\t' '   ' <"$config")"
  preset="$(printf '%s' "$flat" | sed -nE 's/.*"preset" *: *"([^"]*)".*/\1/p' | head -n 1)"
  stack="$(printf '%s' "$flat" | sed -nE 's/.*"stack" *: *"([^"]*)".*/\1/p' | head -n 1)"
  [ -z "$preset" ] || echo "clonk preset: $preset"
  [ -z "$stack" ] || echo "clonk stack: $stack"
fi
exit 0
