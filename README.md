# clonk

A CLI that scaffolds and manages a complete [Claude Code](https://claude.com/claude-code)
workflow for your projects: agents, slash commands, skills, hooks, permissions, a status line,
per-language toolchains with security scanning, and collaboration files for GitHub and GitLab.

> **Status:** early development (0.1.0). Only `clonk --version` exists so far.

## Requirements

- Linux
- Node.js 20 or newer

## Development

```sh
npm ci
npm run check   # lint, type check, format check, tests
npm run build
node dist/cli.js --version
```

## Git flow

Work happens on `feature/*` branches, which merge into a `release/<version>` branch.
Only `release/<version>` branches merge into `main`, and a merge to `main` creates the release.
Commits follow [Conventional Commits](https://www.conventionalcommits.org/).

## License

[MIT](LICENSE)
