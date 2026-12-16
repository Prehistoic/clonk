#!/usr/bin/env bash
# Enforces the gitflow rules for a pull request:
#   - a PR into main must come from release/<version>
#   - that release branch's version must match package.json and have a CHANGELOG section
# Usage: check-branch-policy.sh <base-branch> <head-branch>
set -euo pipefail

base="${1:?usage: check-branch-policy.sh <base-branch> <head-branch>}"
head="${2:?usage: check-branch-policy.sh <base-branch> <head-branch>}"

fail() {
  echo "branch policy: $1" >&2
  exit 1
}

if [[ "$base" != "main" ]]; then
  echo "branch policy: nothing to check for PRs into '$base'"
  exit 0
fi

semver='[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?'
if [[ ! "$head" =~ ^release/($semver)$ ]]; then
  fail "PRs into main must come from release/<version>, got '$head'"
fi
version="${BASH_REMATCH[1]}"

pkg_version="$(node -p "require('./package.json').version")"
if [[ "$pkg_version" != "$version" ]]; then
  fail "branch is release/$version but package.json says $pkg_version"
fi

if ! grep -Fq "## [$version]" CHANGELOG.md; then
  fail "CHANGELOG.md has no '## [$version]' section"
fi

echo "branch policy: release/$version is consistent"
