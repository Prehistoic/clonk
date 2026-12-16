---
name: repo-scaffolding
description: 'How to set up or restructure a repository: layout, docs, tests, CI and security'
---

# Scaffolding a repository

Use this when asked to create a project or to add missing basics. Work in small steps and show the
plan before writing files.

## 1. Find out what exists

- Detect the stack from marker files (`pyproject.toml`, `package.json`, `go.mod`, `Cargo.toml`).
- Read `.clonk/config.json` (stack, profile, scm) and `.claude/toolchain/<stack>.tsv` if present:
  these are the commands the project already agreed on. Use them; do not substitute your own.
- List what is missing from the checklist below. Do not overwrite existing files.

## 2. Checklist

- **README.md**: what it is, how to install, how to run the checks, how to contribute.
- **LICENSE**: ask which licence; never choose silently.
- **CHANGELOG.md**: Keep a Changelog format with an `Unreleased` section.
- **.gitignore**: for the stack, plus secret files (`.env`, `*.pem`, keys).
- **Tests**: a test directory with one real test of one real behaviour, runnable with the declared
  test command.
- **CI**: runs lint, type check, tests, dependency audit and a secrets scan on every pull request.
- **Pre-commit**: formatting, lint and a secrets scan on staged files.
- **Security**: the stack's static analyser and dependency audit, from the toolchain table.
- **Collaboration files**: pull or merge request template and issue templates for the host in
  `.clonk/config.json`.

## 3. Conventions

- Conventional Commits; one concern per commit; feature branches, never the default branch.
- Add tests with every behaviour change; run the declared checks before saying work is done.
- Never put secrets in files, logs or prompts.

## 4. Stack details

Read the file for the detected stack only: `references/python.md`, `references/typescript.md`,
`references/go.md` or `references/rust.md`.
