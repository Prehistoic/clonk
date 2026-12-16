# TypeScript

- Layout: `src/`, `tests/`, `package.json` with `"type": "module"`, `tsconfig.json` with `strict: true`.
- Dev dependencies: typescript, eslint with eslint-plugin-security, prettier, vitest.
- Pin exact versions and commit the lock file; run `npm audit` in CI.
- Scripts: `lint`, `typecheck`, `test`, `build`, `check` (runs the others).
