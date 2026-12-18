# Security

- Read secrets from environment variables only; never put them in code, tests, fixtures or docs.
- Commit a `.env.example` with placeholder values, never the real `.env`.
- Stop and say so if a secret appears in a diff.
- Validate input at boundaries; use parameterised queries and never build shell strings from
  untrusted input.
- Do not use `eval`, unsafe deserialisation or disabled TLS verification.
- Do not log secrets or personal data.
- Review a new dependency (licence, maintenance, advisories) before adding it.
- Run the `sast`, `secrets` and `deps-audit` roles through `.claude/hooks/run-tool.sh`.
