# Rust

- Return `Result` and propagate with `?`.
- Do not use `unwrap` or `expect` outside tests.
- Avoid needless `clone` and `unsafe`; document every `unsafe` block with a `SAFETY:` comment.
- Use `thiserror` for library error types and `anyhow` in binaries.
