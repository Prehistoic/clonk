#!/usr/bin/env bash
# Shared secret rules for the clonk hooks. Sourced, never run on its own.
# Installed by clonk with the prompt-secret-scan hook; other hooks may source it too.
#
# One rule per line, as `name|regex`. The regex is an extended regex for `grep -E` and may itself
# contain `|`: the name ends at the first one. Keep every pattern case-explicit (no flags), so the
# list stays a plain data table.

_SECRET_RULES=$(
  cat <<'RULES'
AWS access key|AKIA[0-9A-Z]{16}
GitHub token|gh[pousr]_[A-Za-z0-9]{36,}
Anthropic API key|sk-ant-[A-Za-z0-9_-]{20,}
Slack token|xox[baprs]-[A-Za-z0-9-]{10,}
private key block|-----BEGIN ([A-Z]+ )?PRIVATE KEY-----
hard-coded credential|([Aa][Pp][Ii][_-]?[Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]([Ww][Oo][Rr])?[Dd])["']?[[:space:]]*[:=][[:space:]]*["'][A-Za-z0-9/+=_-]{20,}["']
RULES
)

# Reads text on stdin and prints the name of each rule it matches, one per line. Never prints the
# text or the match itself.
find_secrets() {
  local text line name pattern
  text="$(cat)"
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    name="${line%%|*}"
    pattern="${line#*|}"
    if printf '%s\n' "$text" | grep -Eq -- "$pattern"; then
      printf '%s\n' "$name"
    fi
  done <<<"$_SECRET_RULES"
}
