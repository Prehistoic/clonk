# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Component catalog: every installable component carries metadata (what it does, when to use it,
  trade-offs, requirements, presets) that is validated on load.
- `clonk info [component]` shows that documentation in the terminal; `docs/components/` holds the
  generated pages and a test fails if they drift from the templates.
- Seed components: the `/review` command and the Conventional Commits rule.
- Core engine (internal): validated manifest, safe path handling that refuses traversal and symlink
  escapes, atomic file writes, three-way text and JSON merging, managed Markdown sections, and
  timestamped backups with restore.

## [0.2.0] - 2026-12-16

### Added

- Update check: a one-line notice when a newer release exists, cached for 24 hours, silent
  offline, in CI and when output is not a terminal, and easy to turn off.
- `clonk update` and `clonk update --check`.

## [0.1.0] - 2026-12-16

### Added

- CLI entry point with `--version`.
- TypeScript, ESLint, Prettier and Vitest tooling.
- CI workflow (lint, type check, format, tests, build, dependency audit, secrets scan).
- Branch policy workflow enforcing the `feature/*` -> `release/*` -> `main` flow.
- MIT license.
- `install.sh`: curl installer with checksum verification, atomic install and upgrade in place.
- Release workflow: a merge to `main` publishes a GitHub release from the changelog section,
  with a tarball and a checksum file.
