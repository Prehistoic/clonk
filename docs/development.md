# Development

How to work on clonk itself. For how releases are published, see [publishing.md](publishing.md).

## Setup

You need Node.js 20 or newer (and `python3` for the end-to-end tests).

```sh
git clone https://github.com/Prehistoic/clonk.git
cd clonk
npm ci
npm run check
node dist/cli.js --version   # after `npm run build`
```

## npm scripts

| Script                 | What it does                                                                  |
| ---------------------- | ----------------------------------------------------------------------------- |
| `npm run check`        | Lint, type check, format check and the unit tests: run it before every commit |
| `npm test`             | The unit tests only (`vitest run`)                                            |
| `npm run build`        | Compile `src/` to `dist/`                                                     |
| `npm run docs`         | Build, then regenerate `docs/components/` from the templates                  |
| `npm run docs:check`   | Build, then fail if `docs/components/` is out of date                         |
| `npm run stacks`       | Build, then regenerate `templates/components/stack/` from `templates/stacks/` |
| `npm run stacks:check` | Build, then fail if the generated stack components are out of date            |
| `npm run test:e2e`     | Build, then drive the built CLI in a pseudo-terminal (needs `python3`)        |
| `npm run format`       | Format everything with prettier (`format:check` only reports)                 |
| `npm run try`          | Build the release tarball and open a shell with that `clonk` (see below)      |

### Trying a build without releasing it

```sh
npm run try                # a shell in a fresh temporary git repository
npm run try -- ~/some/app  # the same, inside an existing project
```

It builds the same tarball the release publishes, unpacks it under `~/.cache/clonk-try`, and starts
a shell where `clonk` is that build. Your installed clonk is not touched, and `CLAUDE_CONFIG_DIR`
points at a throwaway directory, so `clonk user ...` does not change your real `~/.claude`. Type
`exit` to leave. `init` can still install tools into the project and download `betterleaks` into
`~/.local/bin`, so answer no to the install question, or use a scratch project, when that matters.

CI runs `check`, the end-to-end tests, `shellcheck` on the shell scripts, the dependency audit and
a secrets scan.

## Finishing a feature

Before opening the pull request, run the `code-simplifier` agent on the branch against its base
branch (the release branch, or `main` when there is none), apply the findings worth keeping, and
commit them as their own small commit. Then run `npm run check` once more. It is guidance, not a
gate: CI does not check it, but the pull request template has a line for it. Claude Code's built-in
`/simplify` is an alternative where it is available; it applies the fixes itself.

## Project layout

```
src/
  cli.ts, program.ts   entry point and the command tree
  commands/            one file per command (init, doctor, upgrade, ...)
  core/                the engine: catalog, install plan, manifest, merge, backups, detection
  ui/                  prompts, terminal formatting and the review screen
templates/
  components/<kind>/<name>/   the installable components (see below)
  stacks/<stack>/      toolchain.yaml and rule.md per language; stacks/common is shared
scripts/               docs and stack generators, release helpers
tests/                 unit tests (vitest); tests/e2e drives the CLI in a pseudo-terminal
docs/                  hand-written docs; docs/components is generated
```

`templates/` ships inside the package, so everything under it must work from an installed copy.

## Generated files

Two directories are generated. Never edit them by hand: change the source, run the generator and
commit the result, or CI and the unit tests fail.

- `docs/components/`: the component catalog pages. Source: every `component.yaml` plus
  `src/core/docs.ts`. Run `npm run docs`.
- `templates/components/stack/<stack>/`: the stack components (hooks, permissions, CLAUDE.md
  commands). Source: `templates/stacks/<stack>/toolchain.yaml` and `rule.md`. Run
  `npm run stacks`. Edit the toolchain there, not the generated component, so the hooks and the
  commands cannot disagree with it.

How `clonk init` installs a tool is the tool's `installers` map, one recipe per package manager
(`uv`, `pip` or `poetry` for Python, `default` where a stack has one way). A recipe has either
`run` (the install command) or `download` (a pinned archive), optionally `before` and `after`
commands (run once, however many tools share them), `create` (`{file, run}`: the command that makes
the dependency file when it does not exist yet, such as `uv init --bare`), and `declare`: where the tool is listed so
that everyone who clones the project gets it. `declare: {file, name}` is written by the install
command and only read by clonk; `declare: {file, line}` is a line clonk adds itself, as part of
the install transaction. A tool with no recipe for the project's manager is shown with its
`install` text for the user to follow.

If you change a component, run `npm run docs`. If you change a stack, run `npm run stacks` and then
`npm run docs`. `docs:check` and `stacks:check` verify both.

## Conventions

- Make small, focused changes; one concern per commit.
- Write [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`,
  `refactor:`, `test:`, `chore:`).
- Add or update tests with every behaviour change, and run `npm run check` first.
- Follow the conventions already in the code before introducing new ones; no speculative features.
- Handle errors explicitly and validate input at boundaries.
- Do not mention AI tools in commit messages or pull request text, and do not add co-author
  trailers.
- Never commit secrets. Do not write secret-looking literals in tests: the CI secrets scan
  (betterleaks) covers the whole history. If a fixture truly needs one, add a narrow exception to
  `.betterleaks.toml`: one file and one exact value, with a comment saying why.

## Adding a component

A component is a directory `templates/components/<kind>/<name>/`. The kind is one of `core`,
`agent`, `command`, `skill`, `hook`, `stack`, `rule`, `mcp`, `ci`, `repo-file`, `scm-file` and
`user`; the name is lower-case letters, digits and dashes. The loader in `src/core/catalog.ts`
validates everything and reports all problems together, so the quickest check is running the tests.

### component.yaml

| Key                | Required | Meaning                                                                                                                                                                                                                                                                             |
| ------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `summary`          | yes      | One line, at most 100 characters; shown in listings                                                                                                                                                                                                                                 |
| `description`      | yes      | What the component does and what it installs                                                                                                                                                                                                                                        |
| `whenToUse`        | yes      | When it is worth installing                                                                                                                                                                                                                                                         |
| `tradeoffs`        | yes      | What it costs or cannot do                                                                                                                                                                                                                                                          |
| `requires`         | no       | Free-text prerequisites (for example `git`), shown to the user                                                                                                                                                                                                                      |
| `requiredCommands` | no       | Command names that must be on the `PATH`; `clonk doctor` checks them. Names only, no paths or shell syntax                                                                                                                                                                          |
| `exclusiveWith`    | no       | Ids of components that write the same files; at most one may be installed. Both sides must list each other                                                                                                                                                                          |
| `presets`          | no       | Any of `minimal`, `default`, `custom`: the presets that include it. `minimal` and `default` are installed as listed; `custom` starts from the `default` set and lets the user pick from the components of the grouped kinds (agent, command, skill, hook, rule, mcp, ci, repo-file) |
| `merge`            | no       | JSON fragments merged additively into shared files, keyed by project-relative path (for example `.claude/settings.json`)                                                                                                                                                            |
| `gitignore`        | no       | Lines added to the clonk-managed section of `.gitignore`                                                                                                                                                                                                                            |

Unknown keys are rejected. Next to `component.yaml`:

- `files/` holds the files to install, laid out as in the project (`files/.claude/commands/x.md`
  installs `.claude/commands/x.md`). The executable bit is kept.
- `claude-md.md` is the body of a clonk-managed section in `CLAUDE.md`. Keep it short: it is loaded
  in every session.

A component must install something: `files/`, a `merge` fragment, `claude-md.md` or `gitignore`
lines. Other rules the loader enforces:

- Each kind has allowed paths: commands in `.claude/commands/<file>.md`, agents in
  `.claude/agents/`, rules in `.claude/rules/`, skills under `.claude/skills/<name>/`, hooks under
  `.claude/hooks/` (plus `.claude/statusline.sh` and `.betterleaks.toml`).
- Nothing may be installed inside `.clonk/`.
- Command files need frontmatter with `description`; agents and skills (`SKILL.md`) need `name`
  (equal to the component name) and `description`.
- A file has one owner, except among components that declare each other `exclusiveWith`.

### Walk-through: a `/hello` command

1. Create the directory and the file it installs:

   ```sh
   mkdir -p templates/components/command/hello/files/.claude/commands
   ```

   `templates/components/command/hello/files/.claude/commands/hello.md`:

   ```markdown
   ---
   description: Greet the user and summarise the repository
   allowed-tools: Read, Glob
   ---

   Greet the user, then summarise what this repository contains in three bullet points.
   ```

2. Describe it in `templates/components/command/hello/component.yaml`:

   ```yaml
   summary: Greet the user and summarise the repository
   description: |
     Adds the `/hello` slash command. Claude greets you and summarises the repository in three
     bullet points. It only reads files.
   whenToUse: |
     When you open a repository for the first time and want a quick orientation.
   tradeoffs: |
     The summary is only as good as what Claude finds in a quick look; it does not run your code.
   presets:
     - custom
   ```

   The existing `command/review` component is a good model.

3. Check it: `npx vitest run tests/catalog.test.ts`, then `node dist/cli.js info hello` after
   `npm run build`. Mistakes are reported with the component id and the rule that failed.

4. Regenerate the catalog pages with `npm run docs` and commit them with the component.

5. Add a test next to similar ones in `tests/` for any behaviour the component carries (a hook
   script, a merge fragment), and update tests that count components or files per preset if they
   now fail.

### Other kinds

- Stack components are generated; edit `templates/stacks/<stack>/toolchain.yaml` and `rule.md`,
  then run `npm run stacks`.
- Shell hooks (`hook/*`, and `.sh` files elsewhere) must pass `shellcheck`, which CI runs on
  `install.sh`, `scripts/*.sh` and the hook scripts. Run it locally before pushing.
- Hooks that change settings do it with a `merge` fragment in `component.yaml`; see
  `hook/guard-bash` for a `PreToolUse` example.
