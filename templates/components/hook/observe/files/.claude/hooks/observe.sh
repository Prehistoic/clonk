#!/usr/bin/env bash
# PostToolUse hook: appends one line per tool call to .clonk/observability/events.jsonl.
# Installed by clonk. Records only the tool name and a timestamp, never commands or file contents.
# It never blocks: any problem is ignored.
set -u

flat="$(cat | tr '\n\r\t' '   ')"
tool="$(printf '%s' "$flat" | sed -nE 's/.*"tool_name" *: *"([A-Za-z0-9_:.-]*)".*/\1/p' | head -n 1)"
[ -n "$tool" ] || exit 0

dir="${CLAUDE_PROJECT_DIR:-$PWD}/.clonk/observability"
mkdir -p "$dir" 2>/dev/null || exit 0
printf '{"ts":"%s","event":"tool","detail":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$tool" \
  >>"$dir/events.jsonl" 2>/dev/null || true
exit 0
