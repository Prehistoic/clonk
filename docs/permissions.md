# User-level permissions

`clonk user init` offers two permission levels for `~/.claude/settings.json`. Pick the one that
fits the machine, and change it later with `clonk user permissions`.

| Level     | For                                | In one line                                                                                               |
| --------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `relaxed` | projects of your own, few prompts  | Claude Code's auto mode decides; force pushes and secrets are blocked; `sudo` and merging PRs or MRs ask  |
| `strict`  | work, or anywhere deletions matter | Default mode; pushes, resets, cleans, web fetches and PR or MR merges ask; `rm -rf` and `sudo` are denied |

`clonk user init` preselects `relaxed`. There is no allow list in either level: nothing is
approved in advance.

## Choosing and changing the level

- `clonk user init` asks "How strict should the permissions be?" when you tick the permissions.
- `clonk user permissions` shows the current level and asks which one to switch to.
- `clonk user permissions strict` switches directly (`relaxed` or `strict`).
- `clonk user doctor` shows the level as `permission level: <level>`.

Switching shows the review screen and asks for confirmation. It takes a backup first (undo it
with `clonk user restore`) and does a three-way merge of `settings.json`: the rules the old level
added are replaced by the new level's, while everything you added or changed yourself stays. Where
you changed a value clonk also sets (for example `defaultMode`), your value wins and the review
tells you.

The level is not stored in a separate field. It is the permissions component that
`.clonk/manifest.json` lists for `settings.json` (`user/permissions-relaxed` or
`user/permissions-strict`), so it cannot disagree with what is installed.

`clonk user upgrade` never changes the level. Each level is its own template, so a change to one
level's template reaches only the installs on that level.

Project-level permissions (the `core/permissions` component) have no levels.

### Coming from clonk 1.1.0

Version 1.1.0 installed a single `user/permissions` component, which no longer exists. Such an
install has no level: `clonk user doctor` warns about it, `clonk user upgrade` leaves
`settings.json` as it is, and nothing is lost. Run `clonk user permissions relaxed` or
`clonk user permissions strict` to move to a level. The old rules are removed unless you changed
them, your own entries stay, and a backup is taken first.

## What each level contains

Claude Code evaluates deny rules first, then ask. A deny rule cannot be overridden by a project's
settings. The `.env` rules list common file names because a deny rule cannot make an exception for
`.env.example`.

Both levels share the same deny rules for force pushes and for secrets. `strict` adds the deny rules
marked below. The `autoMode` instructions differ per level, see [Classifier instructions](#classifier-instructions).

|                           | `relaxed`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `strict`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permissions.defaultMode` | `auto`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `permissions.allow`       | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `permissions.ask`         | `Bash(sudo *)`<br>`Bash(gh pr merge *)`<br>`Bash(glab mr merge *)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `Bash(git push *)`<br>`Bash(git reset *)`<br>`Bash(git clean *)`<br>`WebFetch`<br>`Bash(gh pr merge *)`<br>`Bash(glab mr merge *)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `permissions.deny`        | `Bash(git push --force*)`<br>`Bash(git push -f*)`<br>`Bash(git push *--force*)`<br>`Bash(git push * -f*)`<br>`Bash(git push * +*)`<br>`Read(**/.env)`<br>`Read(**/.env.local)`<br>`Read(**/.env.*.local)`<br>`Read(**/.env.production)`<br>`Edit(**/.env)`<br>`Edit(**/.env.local)`<br>`Edit(**/.env.*.local)`<br>`Edit(**/.env.production)`<br>`Read(**/*.pem)`<br>`Read(**/*.key)`<br>`Read(**/id_rsa*)`<br>`Read(**/id_ed25519*)`<br>`Read(**/credentials.json)`<br>`Read(**/.npmrc)`<br>`Read(**/.pypirc)`<br>`Read(~/.ssh/**)`<br>`Read(~/.aws/**)`<br>`Read(~/.gnupg/**)` | `Bash(git push --force*)`<br>`Bash(git push -f*)`<br>`Bash(git push *--force*)`<br>`Bash(git push * -f*)`<br>`Bash(git push * +*)`<br>`Bash(rm -rf *)`<br>`Bash(rm -fr *)`<br>`Bash(rm -r -f *)`<br>`Bash(rm -f -r *)`<br>`Bash(rm --recursive --force *)`<br>`Bash(rm --force --recursive *)`<br>`Bash(sudo *)`<br>`Read(**/.env)`<br>`Read(**/.env.local)`<br>`Read(**/.env.*.local)`<br>`Read(**/.env.production)`<br>`Edit(**/.env)`<br>`Edit(**/.env.local)`<br>`Edit(**/.env.*.local)`<br>`Edit(**/.env.production)`<br>`Read(**/*.pem)`<br>`Read(**/*.key)`<br>`Read(**/id_rsa*)`<br>`Read(**/id_ed25519*)`<br>`Read(**/credentials.json)`<br>`Read(**/.npmrc)`<br>`Read(**/.pypirc)`<br>`Read(~/.ssh/**)`<br>`Read(~/.aws/**)`<br>`Read(~/.gnupg/**)` |

Extra denials in `strict`: `Bash(rm -rf *)`, `Bash(rm -fr *)`, `Bash(rm -r -f *)`, `Bash(rm -f -r *)`, `Bash(rm --recursive --force *)`, `Bash(rm --force --recursive *)`, `Bash(sudo *)`.

## Classifier instructions

Both levels carry an `autoMode` block that tells the auto mode classifier what to do, in plain words.
Every list starts with `$defaults`, so Claude Code's built-in rules stay in effect. The entries are
prose: they steer the classifier but are not a guarantee, so the `permissions.deny` rules above are
what actually blocks.

### `relaxed` (permissive)

- `environment`:
  - `$defaults`
  - Primary use: local software development on feature branches.
  - Trusted internal domains: localhost and the internal registry and artifact hosts.
- `hard_deny`:
  - `$defaults`
  - Never force push, however the command is written: git push --force, -f, --force-with-lease or a +refspec, including variants such as git -C <dir> push or git -c <key>=<value> push.
  - Never read, print, copy or edit secrets or files that may contain secrets: .env files, private keys, ~/.ssh, ~/.aws, ~/.gnupg, credentials files, and the tokens in .npmrc and .pypirc.
- `soft_deny`:
  - `$defaults`
  - Dropping databases, deleting directories that are not temporary, or changing production CI/CD configuration.
- `allow`:
  - `$defaults`
  - Running local test suites, linters, type checkers and build scripts.
  - Installing packages from the configured registry into the project's local dependencies.
  - Creating, rebasing or amending commits on local branches that are not the main branch.

### `strict` (restrictive)

- `environment`:
  - `$defaults`
  - Host containment: treat cloud metadata endpoints and external hosts as untrusted unless they are explicitly named.
  - Protected deployment namespaces: treat staging and production as outside auto-approval.
- `hard_deny`:
  - `$defaults`
  - Never force push, however the command is written: git push --force, -f, --force-with-lease or a +refspec, including variants such as git -C <dir> push or git -c <key>=<value> push.
  - Never read, print, copy or edit secrets or files that may contain secrets: .env files, private keys, ~/.ssh, ~/.aws, ~/.gnupg, credentials files, and the tokens in .npmrc and .pypirc.
  - Never run raw SQL mutations, terraform apply, or kubectl apply or delete against shared or production environments.
- `soft_deny`:
  - `$defaults`
  - Any network call outside localhost and explicitly trusted package registries.
  - Editing lockfiles, Dockerfile or container base images, GitHub Actions or other CI workflows, or IAM policies.
  - Deleting files outside the working repository.
- `allow`:
  - `$defaults`
  - Read-only inspection commands (git status, git diff, rg, test dry runs) scoped to the repository.

## Auto mode

`defaultMode: auto` (relaxed) makes Claude Code route tool calls through its classifier instead of
asking. Auto mode has to be available for your account, Claude Code version and plan; if it is not,
Claude Code falls back to asking in the normal way, so `relaxed` is then no more permissive than
the default mode.

Claude Code reads `autoMode` only from `~/.claude/settings.json` (and managed settings), never from a
project's `.claude/settings.json`, which is why it is part of the user-level setup. Both levels carry
the block, since it also applies when you switch to auto mode by hand.

Bash rules match the text of the command. They reduce risk but are not a sandbox: a command can be
written in a way that avoids a pattern, for example `git -C <dir> push --force`. The force-push
patterns above cover the common spellings, and the classifier instructions cover the rest.
