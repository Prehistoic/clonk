# Python

- Keep code under `src/` and use type hints on public functions.
- Never use a bare `# type: ignore`; name the error code and say why.
- Catch specific exceptions and never swallow one silently.
- Write pytest tests as arrange, act, assert; use fixtures and `parametrize` over copy-paste.
- Manage dependencies with `uv` and commit the lock file.
