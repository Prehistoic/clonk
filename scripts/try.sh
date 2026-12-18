#!/usr/bin/env bash
# Builds the release tarball from this checkout and opens a shell where `clonk` is that build, in a
# throwaway project, without touching your installed clonk or your real ~/.claude.
#
# Usage: scripts/try.sh [project-dir]
#   project-dir  an existing project to try it in (default: a fresh temporary git repository)
#
# Environment: CLONK_TRY_DIR  where the build is unpacked (default ~/.cache/clonk-try)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
try="${CLONK_TRY_DIR:-$HOME/.cache/clonk-try}"
version="$(node -p "require('$root/package.json').version")"

rm -rf "$try"
mkdir -p "$try/bin"
"$root/scripts/build-release.sh" "$try/release" >/dev/null
tar -xzf "$try/release/clonk-$version.tar.gz" -C "$try"
ln -s "$try/clonk-$version/dist/cli.js" "$try/bin/clonk"

if [ -n "${1:-}" ]; then
  project="$(cd "$1" && pwd)"
else
  project="$(mktemp -d /tmp/clonk-try-project.XXXXXX)"
  git -C "$project" init -q
fi

export PATH="$try/bin:$PATH"
# `clonk user ...` works on this directory instead of your real ~/.claude.
export CLAUDE_CONFIG_DIR="$try/claude-user"

echo "clonk $(clonk --version) (built from $(git -C "$root" rev-parse --short HEAD), your installed clonk is untouched)"
echo "project:           $project"
echo "user-level config: $CLAUDE_CONFIG_DIR"
echo "Type 'exit' to leave. Nothing is installed globally."
cd "$project"
exec "${SHELL:-bash}"
