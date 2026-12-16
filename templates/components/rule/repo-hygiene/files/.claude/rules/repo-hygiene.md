# Repository hygiene

- Never commit secrets, tokens or private keys. Stop and say so if one appears in a diff.
- Keep CHANGELOG.md updated under `Unreleased` for every user-visible change.
- Write commits in the Conventional Commits format, one concern each.
- Add or update tests with every behaviour change.
- Run the project's declared checks (`.claude/hooks/run-tool.sh <role>`, or the commands in
  CLAUDE.md) before saying work is done, and report failures as they are.
