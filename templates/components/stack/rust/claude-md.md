## Rust toolchain

Run checks through the wrapper. A missing lint, format or test tool is skipped with a warning; a missing security tool is reported loudly and must not be ignored.

- `.claude/hooks/run-tool.sh lint`: `cargo clippy --all-targets -- -D warnings`
- `.claude/hooks/run-tool.sh format`: `cargo fmt`
- `.claude/hooks/run-tool.sh typecheck`: `cargo check --all-targets`
- `.claude/hooks/run-tool.sh test`: `cargo test`
- `.claude/hooks/run-tool.sh deps-audit`: `cargo audit`
- `.claude/hooks/run-tool.sh secrets`: `betterleaks git . --config .betterleaks.toml`

Run `clonk doctor` to see which tools are installed here.
