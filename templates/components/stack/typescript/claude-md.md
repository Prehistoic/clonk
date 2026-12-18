## TypeScript toolchain

Run checks through the wrapper. A missing lint, format or test tool is skipped with a warning; a missing security tool is reported loudly and must not be ignored.

- `.claude/hooks/run-tool.sh lint`: `npx --no-install eslint .`, `npx --no-install eslint .`
- `.claude/hooks/run-tool.sh format`: `npx --no-install prettier --write .`
- `.claude/hooks/run-tool.sh typecheck`: `npx --no-install tsc --noEmit`
- `.claude/hooks/run-tool.sh test`: `npx --no-install vitest run`
- `.claude/hooks/run-tool.sh sast`: `npx --no-install eslint .`
- `.claude/hooks/run-tool.sh deps-audit`: `npm audit --audit-level=high`
- `.claude/hooks/run-tool.sh secrets`: `betterleaks git . --config .betterleaks.toml`

Run `clonk doctor` to see which tools are installed here.
