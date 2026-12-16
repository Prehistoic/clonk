#!/usr/bin/env bash
# Prints the body of the CHANGELOG.md section for a version (used as release notes).
# Usage: changelog-section.sh <version>
set -euo pipefail

version="${1:?usage: changelog-section.sh <version>}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

notes="$(awk -v header="## [$version]" '
  index($0, header) == 1 { found = 1; next }
  found && /^## \[/ { exit }
  found { print }
' "$root/CHANGELOG.md")"

if [[ -z "${notes//[[:space:]]/}" ]]; then
  echo "changelog-section: no notes found for $version" >&2
  exit 1
fi

printf '%s\n' "$notes"
