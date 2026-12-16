#!/usr/bin/env bash
# clonk installer.
#
#   curl -fsSL https://raw.githubusercontent.com/Prehistoic/clonk/main/install.sh | bash
#
# Environment variables:
#   CLONK_VERSION   version to install (default: latest published release)
#   CLONK_HOME      install location (default: ~/.local/share/clonk)
#   CLONK_BIN_DIR   where the `clonk` symlink goes (default: ~/.local/bin)
#   CLONK_REPO      GitHub repository (default: Prehistoic/clonk)
#   CLONK_BASE_URL  release download base URL (default: GitHub releases; used by tests)
#
# The whole script is wrapped in main() so a truncated download cannot run half of it.
set -euo pipefail

MIN_NODE_MAJOR=20

# Globals (not locals) so the EXIT trap can still see them when main has returned.
TMP_DIR=""
STAGING_DIR=""

cleanup() {
  [[ -z "$TMP_DIR" ]] || rm -rf "$TMP_DIR"
  [[ -z "$STAGING_DIR" ]] || rm -rf "$STAGING_DIR"
}

say() { printf 'clonk: %s\n' "$*"; }
warn() { printf 'clonk: warning: %s\n' "$*" >&2; }
die() {
  printf 'clonk: error: %s\n' "$*" >&2
  exit 1
}

need_cmd() {
  command -v "$1" > /dev/null 2>&1 || die "'$1' is required but was not found"
}

check_node() {
  command -v node > /dev/null 2>&1 \
    || die "Node.js $MIN_NODE_MAJOR or newer is required, but node was not found. Install it, then re-run this script."
  local major
  major="$(node -p 'process.versions.node.split(".")[0]')" \
    || die "could not determine the Node.js version"
  if [[ ! "$major" =~ ^[0-9]+$ ]] || ((major < MIN_NODE_MAJOR)); then
    die "Node.js $MIN_NODE_MAJOR or newer is required, found major version '$major'."
  fi
}

resolve_version() {
  local repo="$1" version="${CLONK_VERSION:-}"
  if [[ -z "$version" ]]; then
    local json
    json="$(curl -fsSL --connect-timeout 15 "https://api.github.com/repos/${repo}/releases/latest")" \
      || die "could not look up the latest release of ${repo}"
    version="$(printf '%s\n' "$json" | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1)"
    [[ -n "$version" ]] || die "no published release found for ${repo}"
  fi
  version="${version#v}"
  # The version ends up in file paths and URLs, so only accept a strict semver shape.
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] \
    || die "invalid version '$version'"
  printf '%s\n' "$version"
}

download() {
  local url="$1" dest="$2"
  curl -fsSL --retry 3 --connect-timeout 15 -o "$dest" "$url" \
    || die "download failed: $url"
}

verify_checksum() {
  local dir="$1" file="$2"
  grep -F "  ${file}" "$dir/checksums.txt" > "$dir/expected.sha256" \
    || die "no checksum listed for ${file}"
  (cd "$dir" && sha256sum --check --status expected.sha256) \
    || die "checksum verification failed for ${file}; nothing was installed"
}

swap_symlink() {
  # Atomically point link at target (rename over the old link).
  local target="$1" link="$2" tmp
  tmp="${link}.new.$$"
  ln -sfn "$target" "$tmp"
  mv -T "$tmp" "$link"
}

main() {
  local repo="${CLONK_REPO:-Prehistoic/clonk}"
  local base_url="${CLONK_BASE_URL:-https://github.com/${repo}/releases/download}"
  local home_dir="${CLONK_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/clonk}"
  local bin_dir="${CLONK_BIN_DIR:-$HOME/.local/bin}"

  need_cmd curl
  need_cmd tar
  need_cmd sha256sum
  check_node

  local version name
  version="$(resolve_version "$repo")"
  name="clonk-${version}"
  say "installing ${version}"

  mkdir -p "$home_dir/versions" "$bin_dir" 2> /dev/null \
    || die "cannot create $home_dir or $bin_dir; check the permissions"
  [[ -w "$home_dir" && -w "$bin_dir" ]] \
    || die "$home_dir and $bin_dir must be writable"

  trap cleanup EXIT
  TMP_DIR="$(mktemp -d)"
  local tmp="$TMP_DIR"

  download "${base_url}/v${version}/${name}.tar.gz" "$tmp/${name}.tar.gz"
  download "${base_url}/v${version}/checksums.txt" "$tmp/checksums.txt"
  verify_checksum "$tmp" "${name}.tar.gz"

  STAGING_DIR="$home_dir/versions/.incoming-${version}.$$"
  mkdir "$STAGING_DIR"
  tar -xzf "$tmp/${name}.tar.gz" -C "$STAGING_DIR" --strip-components=1 \
    || die "could not extract the release archive"
  [[ -f "$STAGING_DIR/dist/cli.js" ]] || die "the release archive does not look like clonk"

  local target="$home_dir/versions/${version}" previous=""
  [[ -L "$home_dir/current" ]] && previous="$(readlink "$home_dir/current")"

  if [[ -d "$target" ]]; then
    mv "$target" "$target.old.$$"
    mv "$STAGING_DIR" "$target"
    rm -rf "$target.old.$$"
  else
    mv "$STAGING_DIR" "$target"
  fi
  STAGING_DIR=""

  swap_symlink "$target" "$home_dir/current"
  swap_symlink "$home_dir/current/dist/cli.js" "$bin_dir/clonk"

  # Keep the new version and the one before it; drop the rest.
  local dir
  for dir in "$home_dir"/versions/*; do
    [[ -d "$dir" && "$dir" != "$target" && "$dir" != "$previous" ]] && rm -rf "$dir"
  done

  say "installed $("$bin_dir/clonk" --version) to $home_dir"
  case ":$PATH:" in
    *":$bin_dir:"*) ;;
    *) warn "$bin_dir is not on your PATH; add this to your shell profile: export PATH=\"$bin_dir:\$PATH\"" ;;
  esac
}

main "$@"
