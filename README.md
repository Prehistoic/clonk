# clonk

A CLI that scaffolds and manages a complete [Claude Code](https://claude.com/claude-code)
workflow for your projects: agents, slash commands, skills, hooks, permissions, a status line,
per-language toolchains with security scanning, and collaboration files for GitHub and GitLab.

> **Status:** early development (0.1.0). Only `clonk --version` exists so far.

## Requirements

- Linux
- Node.js 20 or newer

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/Prehistoic/clonk/main/install.sh | bash
```

The installer downloads the latest published release, verifies its SHA-256 checksum, and installs
it under `~/.local/share/clonk` with a `clonk` symlink in `~/.local/bin`. It needs no `sudo`, and it
checks for Node.js 20 or newer but never installs Node for you. Re-run it to upgrade.
Set `CLONK_VERSION=x.y.z` to install a specific version.

## Browsing components

```sh
clonk info                  # list everything clonk can install
clonk info command/review   # what it does, when to use it, trade-offs, what it changes
```

The same pages are in [docs/components](docs/components/README.md).

## Updating

```sh
clonk update          # install the latest release
clonk update --check  # only report whether one exists
```

When a newer release exists, clonk prints a one-line notice after a command. The lookup asks only
the GitHub releases API, is cached for 24 hours, never blocks or fails a command, and sends
nothing about you or your project. It is skipped when output is not a terminal, in CI, and when
turned off:

- `CLONK_NO_UPDATE_CHECK=1` in the environment, or
- `{ "updateCheck": false }` in `~/.config/clonk/config.json`.

`clonk update` only replaces copies installed by `install.sh`.

## Development

```sh
npm ci
npm run check   # lint, type check, format check, tests
npm run docs    # regenerate docs/components from the templates
npm run build
node dist/cli.js --version
```

## Git flow

Work happens on `feature/*` branches, which merge into a `release/<version>` branch.
Only `release/<version>` branches merge into `main`, and a merge to `main` creates the release.
Commits follow [Conventional Commits](https://www.conventionalcommits.org/).

## License

[MIT](LICENSE)
