# Commit messages

- Write commit messages in the Conventional Commits format: `type: short summary`, where the type
  is one of `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `build`, `ci` or `chore`.
- Use an imperative, lower-case summary under 72 characters, without a trailing period.
- Mark breaking changes with `!` after the type (`feat!: ...`) and explain them in the body.
- Make one concern per commit. Do not mix a refactor with a behaviour change, or unrelated files
  with the change they happened to sit next to.
- Explain why in the body when it is not obvious from the diff. The diff already shows what.
