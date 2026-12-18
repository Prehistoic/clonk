# Go

- Wrap errors with `%w` and add context; never ignore a returned error.
- Take `context.Context` as the first parameter of anything that blocks or does I/O.
- Write table-driven tests, with a named case per behaviour.
- Avoid `panic` outside `main` and package initialisation.
- Avoid package-level mutable state; pass dependencies explicitly.
