## Python toolchain

Run checks through the wrapper. A missing lint, format or test tool is skipped with a warning; a missing security tool is reported loudly and must not be ignored.

- `.claude/hooks/run-tool.sh lint`: `ruff check .`
- `.claude/hooks/run-tool.sh format`: `ruff format .`
- `.claude/hooks/run-tool.sh typecheck`: `mypy .`
- `.claude/hooks/run-tool.sh test`: `pytest`
- `.claude/hooks/run-tool.sh sast`: `bandit -r . -q`
- `.claude/hooks/run-tool.sh deps-audit`: `pip-audit`
- `.claude/hooks/run-tool.sh secrets`: `betterleaks git . --config .betterleaks.toml`

Run `clonk doctor` to see which tools are installed here.
