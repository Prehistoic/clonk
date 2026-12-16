# Go

- Layout: `cmd/<app>/`, `internal/`, `go.mod`; tests next to the code as `*_test.go`.
- Tools: golangci-lint, gosec, govulncheck; gofmt is built in.
- Return errors, wrap them with `%w`, and never ignore one silently.
