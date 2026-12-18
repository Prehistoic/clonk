#!/usr/bin/env bash
# Runs the project's tools for one role (lint, format, typecheck, test, sast, deps-audit, secrets),
# as declared in .claude/toolchain/<stack>.tsv. Installed by clonk.
#
# Usage: run-tool.sh <role>
#
# Exit codes:
#   0     every tool ran and found nothing, or a non-security tool is missing (skipped with a warning)
#   N     a tool ran and found problems: its own exit code, passed through unchanged
#   2     bad usage
#
# A missing lint, format, type-check or test tool only warns, so it never blocks work. A missing
# security tool (sast, deps-audit, secrets) warns loudly.
set -u

role="${1:-}"
case "$role" in
  lint | format | typecheck | test | sast | deps-audit | secrets) ;;
  *)
    echo "usage: run-tool.sh <lint|format|typecheck|test|sast|deps-audit|secrets>" >&2
    exit 2
    ;;
esac

root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root" || exit 2

config=".clonk/config.json"
config_value() {
  [ -f "$config" ] || return 0
  sed -n "s/.*\"$1\": *\"\\([^\"]*\\)\".*/\\1/p" "$config" | head -n 1
}

# Tools installed by `clonk init` land in the project virtualenv, Go's bin, Cargo's bin or
# ~/.local/bin, which are often not on the PATH.
for dir in "$root/.venv/bin" "${GOBIN:-${GOPATH:-${HOME:-}/go}/bin}" "${HOME:-}/.cargo/bin" "${HOME:-}/.local/bin"; do
  [ -d "$dir" ] && PATH="$dir:$PATH"
done
# Poetry keeps its virtualenv outside the project unless it is configured to put it in .venv.
if [ "$(config_value packageManager)" = "poetry" ] && [ ! -d "$root/.venv/bin" ] && command -v poetry >/dev/null 2>&1; then
  poetry_env="$(poetry env info --path 2>/dev/null)"
  [ -n "$poetry_env" ] && [ -d "$poetry_env/bin" ] && PATH="$poetry_env/bin:$PATH"
fi
export PATH

stack="${CLONK_STACK:-$(config_value stack)}"

if [ -z "$stack" ]; then
  echo "clonk: no stack is configured, so there is nothing to run for '$role'." >&2
  exit 0
fi
table=".claude/toolchain/$stack.tsv"
if [ ! -f "$table" ]; then
  echo "clonk: $table is missing; run 'clonk doctor'." >&2
  exit 0
fi

is_security=0
case "$role" in sast | deps-audit | secrets) is_security=1 ;; esac

status=0
while IFS=$'\t' read -r -u 3 row_role id _required check run install; do
  case "$row_role" in '' | '#'*) continue ;; esac
  [ "$row_role" = "$role" ] || continue

  read -r -a check_argv <<<"$check"
  read -r -a run_argv <<<"$run"
  if ! "${check_argv[@]}" >/dev/null 2>&1; then
    if [ "$is_security" -eq 1 ]; then
      echo "clonk: SECURITY TOOL MISSING: $id ($role) is not installed, so nothing was checked. Install: $install" >&2
    else
      echo "clonk: $id ($role) is not installed; skipping. Install: $install" >&2
    fi
    continue
  fi

  "${run_argv[@]}"
  code=$?
  if [ "$code" -ne 0 ] && [ "$status" -eq 0 ]; then
    status=$code
  fi
done 3<"$table"

if [ "$status" -ne 0 ]; then
  exit "$status"
fi
exit 0
