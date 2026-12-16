#!/usr/bin/env bash
# Builds the release tarball and its checksum file.
# Usage: build-release.sh <output-dir>
# Produces <output-dir>/clonk-<version>.tar.gz and <output-dir>/checksums.txt
set -euo pipefail

out="${1:?usage: build-release.sh <output-dir>}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$out"
out="$(cd "$out" && pwd)"

cd "$root"
version="$(node -p "require('./package.json').version")"
name="clonk-$version"

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

rm -rf dist
npm run build

mkdir -p "$stage/$name"
cp -R dist templates package.json package-lock.json LICENSE README.md CHANGELOG.md "$stage/$name/"
(cd "$stage/$name" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
chmod +x "$stage/$name/dist/cli.js"

tar --sort=name --owner=0 --group=0 --numeric-owner -cf - -C "$stage" "$name" | gzip -n > "$out/$name.tar.gz"
(cd "$out" && sha256sum "$name.tar.gz" > checksums.txt)

echo "built $out/$name.tar.gz"
