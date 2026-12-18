#!/usr/bin/env bash
# UserPromptSubmit hook: blocks a prompt that contains a credential before it reaches the model.
# Installed by clonk. Exit 2 blocks the prompt and shows the message to you.
#
# It FAILS OPEN: if the input is empty or cannot be understood, the prompt is let through. This is
# a safety net for accidental pastes, not a security boundary, and blocking every prompt because of
# a parsing hiccup would be worse than missing one secret.
# The message names the rule that matched and NEVER repeats the secret itself.
set -u

input="$(cat)"
flat="$(printf '%s' "$input" | tr '\n\r\t' '   ')"

# The prompt is a JSON string: take everything up to the first unescaped quote.
prompt="$(printf '%s' "$flat" | sed -nE 's/.*"prompt" *: *"(([^"\\]|\\.)*)".*/\1/p' | head -n 1)"
[ -n "$prompt" ] || exit 0

# Undo the JSON escapes that matter: line breaks become spaces (so a PEM header split across
# lines is still seen as one), then \" and \\ become the plain characters.
prompt="$(printf '%s' "$prompt" | sed -E 's/\\[nrt]/ /g; s/\\"/"/g; s/\\\\/\\/g')"

# _secrets.sh sits next to this script once installed; fail open if it is missing.
# shellcheck disable=SC1091
source "$(dirname "${BASH_SOURCE[0]}")/_secrets.sh" 2>/dev/null || exit 0

found="$(printf '%s' "$prompt" | find_secrets | paste -sd, - | sed 's/,/, /g')"
if [ -n "$found" ]; then
  echo "clonk: prompt blocked. It looks like it contains a secret ($found). The value is not shown." >&2
  echo "Remove it and send the prompt again. If it is a false positive, edit .claude/hooks/_secrets.sh." >&2
  exit 2
fi
exit 0
