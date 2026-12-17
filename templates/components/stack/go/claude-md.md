## Go toolchain

Run checks through the wrapper. A missing lint, format or test tool is skipped with a warning; a missing security tool is reported loudly and must not be ignored.

- `.claude/hooks/run-tool.sh lint`: `golangci-lint run`
- `.claude/hooks/run-tool.sh format`: `gofmt -w .`
- `.claude/hooks/run-tool.sh typecheck`: `go vet ./...`
- `.claude/hooks/run-tool.sh test`: `go test ./...`
- `.claude/hooks/run-tool.sh sast`: `gosec ./...`
- `.claude/hooks/run-tool.sh deps-audit`: `govulncheck ./...`
- `.claude/hooks/run-tool.sh secrets`: `betterleaks git . --config .betterleaks.toml`

Run `clonk doctor` to see which tools are installed here.
