# Python

- Layout: `src/<package>/`, `tests/`, `pyproject.toml` (PEP 621 metadata), a lock file from `uv`.
- Dev dependencies in a `dev` group: ruff, mypy, pytest, bandit, pip-audit.
- Configure ruff and mypy in `pyproject.toml`; enable strict typing for new code.
- Tests: pytest, files named `test_*.py`, fixtures in `conftest.py`.
