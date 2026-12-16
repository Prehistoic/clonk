#!/usr/bin/env bash
# PreToolUse hook: stops Claude from reading, editing or shell-accessing secret files.
# Installed by clonk. Exit 2 blocks the tool call and shows the message to Claude.
#
# This is the second layer behind the `deny` rules in .claude/settings.json: it also catches shell
# commands such as `cat .env` or `cp ~/.ssh/id_rsa /tmp`, which deny rules cannot express.
# It FAILS CLOSED: if the input cannot be understood, the call is blocked.
set -u

input="$(cat)"
flat="$(printf '%s' "$input" | tr '\n\r\t' '   ')"

block() {
  echo "clonk: blocked. $1" >&2
  echo "If this is intentional, do it yourself outside Claude Code, or adjust .claude/hooks/guard-sensitive.sh." >&2
  log_event blocked "$2"
  exit 2
}

log_event() {
  local dir="${CLAUDE_PROJECT_DIR:-$PWD}/.clonk/observability"
  [ -d "$dir" ] || return 0
  printf '{"ts":"%s","event":"guard-%s","detail":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" >>"$dir/events.jsonl" 2>/dev/null || true
}

field() {
  printf '%s' "$flat" | sed -nE "s/.*\"$1\" *: *\"(([^\"\\\\]|\\\\.)*)\".*/\\1/p" | head -n 1
}

tool="$(field tool_name)"
if [ -z "$tool" ]; then
  block "the hook input was empty or not understood, so the call was refused to be safe." malformed-input
fi

# Is one path-like token a secret file?
sensitive_token() {
  local token="$1" base
  token="${token//\\\//\/}"
  base="${token##*/}"
  case "$token" in
    */.ssh/* | .ssh/* | */.aws/* | .aws/* | */.gnupg/* | .gnupg/*) return 0 ;;
  esac
  case "$base" in
    .env.example | .env.sample | .env.template | .env.dist) return 1 ;;
    .env | .env.* | *.pem | *.key | *.p12 | *.pfx | id_rsa* | id_ed25519* | id_ecdsa* | \
      credentials.json | .npmrc | .pypirc | .netrc) return 0 ;;
  esac
  return 1
}

check_text() {
  local text="$1" token
  # Split on whitespace, quotes and shell operators so every word is looked at on its own.
  text="$(printf '%s' "$text" | tr "\"'\`;|&<>()={},:\\\\" '                ')"
  for token in $text; do
    if sensitive_token "$token"; then
      block "'$token' looks like a secret file and Claude may not touch it." "$tool"
    fi
  done
}

case "$tool" in
  Bash)
    command="$(field command)"
    [ -n "$command" ] || block "a Bash call without a readable command was refused to be safe." malformed-input
    check_text "$command"
    ;;
  Read | Edit | Write | MultiEdit | NotebookEdit)
    path="$(field file_path)"
    [ -n "$path" ] || path="$(field notebook_path)"
    [ -n "$path" ] || block "a $tool call without a readable path was refused to be safe." malformed-input
    check_text "$path"
    ;;
esac
exit 0
