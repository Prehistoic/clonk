#!/usr/bin/env bash
# Claude Code status line: model, git branch, context use and session cost.
# Installed by clonk. Reads the session JSON from stdin; needs only bash, sed and git.
set -u

flat="$(cat | tr '\n\r\t' '   ')"
pick() { printf '%s' "$flat" | sed -nE "$1" | head -n 1; }

model="$(pick 's/.*"model" *: *\{[^}]*"display_name" *: *"([^"]*)".*/\1/p')"
dir="$(pick 's/.*"current_dir" *: *"([^"]*)".*/\1/p')"
used="$(pick 's/.*"context_window" *: *\{[^}]*"used_percentage" *: *([0-9.]+).*/\1/p')"
cost="$(pick 's/.*"total_cost_usd" *: *([0-9.]+).*/\1/p')"

dir="${dir:-$PWD}"
branch="$(git -C "$dir" symbolic-ref --short HEAD 2>/dev/null || git -C "$dir" rev-parse --short HEAD 2>/dev/null || true)"

out="${model:-Claude}"
[ -n "$branch" ] && out="$out · $branch"
[ -n "$used" ] && out="$out · ctx ${used%%.*}%"
[ -n "$cost" ] && out="$out · \$$(printf '%.2f' "$cost" 2>/dev/null || echo "$cost")"
printf '%s\n' "$out"
