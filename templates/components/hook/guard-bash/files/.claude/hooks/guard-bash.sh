#!/usr/bin/env bash
# PreToolUse hook (matcher: Bash): blocks dangerous shell commands. Installed by clonk.
# Exit 2 blocks the tool call and shows the message to Claude.
#
# It only adds what the deny rules in .claude/settings.json cannot express, and leaves secret files
# to guard-sensitive.sh. The command is split into segments on ; & | and newlines, and each segment
# is judged on its own, so a command that merely mentions a blocked string (`echo "rm -rf /"`,
# `grep sudo notes.md`) is allowed. It FAILS CLOSED: if the input cannot be understood, the call is
# blocked.
set -u
set -f

input="$(cat)"
flat="$(printf '%s' "$input" | tr '\n\r\t' '   ')"

log_event() {
  local dir="${CLAUDE_PROJECT_DIR:-$PWD}/.clonk/observability"
  [ -d "$dir" ] || return 0
  printf '{"ts":"%s","event":"guard-%s","detail":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" >>"$dir/events.jsonl" 2>/dev/null || true
}

block() {
  echo "clonk: blocked. $1" >&2
  echo "Do not retry this command. Ask the user to run it outside Claude Code, or adjust .claude/hooks/guard-bash.sh." >&2
  log_event blocked "$2"
  exit 2
}

field() {
  printf '%s' "$flat" | sed -nE "s/.*\"$1\" *: *\"(([^\"\\\\]|\\\\.)*)\".*/\\1/p" | head -n 1
}

tool="$(field tool_name)"
if [ -z "$tool" ]; then
  block "the hook input was empty or not understood, so the call was refused to be safe." malformed-input
fi
[ "$tool" = "Bash" ] || exit 0

# JSON-escaped command -> plain text. An escaped newline separates commands, like ';'.
command="$(field command | sed -e 's/\\n/;/g' -e 's/\\"/"/g' -e 's/\\\//\//g' -e 's/\\\\/\\/g')"
[ -n "$command" ] || block "a Bash call without a readable command was refused to be safe." malformed-input

# The same command with the text inside quotes emptied, so quoted words are never mistaken for commands.
plain="$(printf '%s' "$command" | sed -E "s/\"[^\"]*\"/\"\"/g; s/'[^']*'/''/g")"

root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || echo "$PWD")}"
git_flow="$(sed -nE 's/.*"gitFlow" *: *"([^"]*)".*/\1/p' "$root/.clonk/config.json" 2>/dev/null | head -n 1)"

current_branch() {
  git -C "$root" branch --show-current 2>/dev/null
}

# `main` is always protected, `release/*` only with the release git flow.
protected() {
  case "$1" in
    main) return 0 ;;
    release/*) [ "$git_flow" = "release" ] && return 0 ;;
  esac
  return 1
}

has_flag() { # has_flag <pattern> <args...>: does any argument match the glob pattern?
  local pattern="$1" arg
  shift
  for arg in "$@"; do
    # shellcheck disable=SC2254 # the pattern is meant to be a glob
    case "$arg" in $pattern) return 0 ;; esac
  done
  return 1
}

# Does a short-option cluster such as -fu contain the letter? Long options never match.
has_short() { # has_short <letter> <args...>
  local letter="$1" arg
  shift
  for arg in "$@"; do
    case "$arg" in
      --*) ;;
      -*"$letter"*) return 0 ;;
    esac
  done
  return 1
}

# The case patterns below are the literal text $HOME and ${HOME}: they must not expand.
# shellcheck disable=SC2016
check_rm() {
  local arg target recursive=0 force=0
  for arg in "$@"; do
    case "$arg" in
      --recursive) recursive=1 ;;
      --force) force=1 ;;
      --*) ;;
      -*)
        case "$arg" in *r* | *R*) recursive=1 ;; esac
        case "$arg" in *f*) force=1 ;; esac
        ;;
    esac
  done
  [ "$recursive" = 1 ] && [ "$force" = 1 ] || return 0
  for arg in "$@"; do
    target="${arg//[\"\']/}"
    case "$target" in
      / | /\* | \~ | \~/ | \~/\* | '$HOME' | '$HOME'/ | '$HOME'/\* | '${HOME}' | '${HOME}'/ | '${HOME}'/\*)
        block "'rm -rf $target' would wipe the root or home directory." "rm-rf-root"
        ;;
    esac
  done
}

switched=0

check_git() {
  local sub="" arg skip=0 args=() positional=()
  # Find the subcommand, skipping git's own options (-C <dir>, -c <k=v>, --no-pager ...).
  for arg in "$@"; do
    if [ "$skip" = 1 ]; then
      skip=0
      continue
    fi
    if [ -z "$sub" ]; then
      case "$arg" in
        -C | -c) skip=1 ;;
        -*) ;;
        *) sub="$arg" ;;
      esac
    else
      args+=("$arg")
    fi
  done
  [ -n "$sub" ] || return 0
  for arg in ${args[@]+"${args[@]}"}; do
    case "$arg" in -*) ;; *) positional+=("$arg") ;; esac
  done

  case "$sub" in
    checkout | switch)
      switched=1
      return 0
      ;;
    reset)
      if has_flag --hard ${args[@]+"${args[@]}"}; then
        block "'git reset --hard' throws away uncommitted work. Use 'git stash' or 'git restore <file>' to undo specific changes instead." "git-reset-hard"
      fi
      ;;
    commit | push) ;;
    *) return 0 ;;
  esac

  # commit and push only from here on.
  if has_flag --no-verify ${args[@]+"${args[@]}"} || has_flag --no-gpg-sign ${args[@]+"${args[@]}"}; then
    block "'git $sub' with --no-verify or --no-gpg-sign skips the hooks and signing. Fix what the hooks report and commit normally." "git-skip-checks"
  fi
  if [ "$sub" = commit ] && has_short n ${args[@]+"${args[@]}"}; then
    block "'git commit -n' skips the git hooks. Fix what the hooks report and commit normally." "git-skip-checks"
  fi

  if [ "$sub" = commit ]; then
    local branch=""
    [ "$switched" = 1 ] || branch="$(current_branch)"
    if [ -n "$branch" ] && protected "$branch"; then
      block "committing straight to '$branch' is not allowed. Create a feature branch first: git switch -c feature/<name>." "commit-protected"
    fi
    return 0
  fi

  # push
  if has_flag --force ${args[@]+"${args[@]}"} || has_short f ${args[@]+"${args[@]}"} || has_flag '+*' ${positional[@]+"${positional[@]}"}; then
    block "a force push can overwrite other people's commits. Use 'git push --force-with-lease' if you really must rewrite history." "git-force-push"
  fi
  local branch="" ref dst refspecs=("${positional[@]:1}")
  [ "$switched" = 1 ] || branch="$(current_branch)"
  if [ "${#refspecs[@]}" -eq 0 ]; then
    if [ -n "$branch" ] && protected "$branch"; then
      block "pushing '$branch' directly is not allowed. Push a feature branch and open a pull request instead." "push-protected"
    fi
    return 0
  fi
  for ref in "${refspecs[@]}"; do
    dst="${ref##*:}"
    dst="${dst#refs/heads/}"
    [ "$dst" != HEAD ] || dst="$branch"
    if [ -n "$dst" ] && protected "$dst"; then
      block "pushing to '$dst' directly is not allowed. Push a feature branch and open a pull request instead." "push-protected"
    fi
  done
}

check_segment() {
  local seg="$1" words=() word
  read -ra words <<<"$seg"
  # Skip leading VAR=value assignments and wrappers that run another command.
  while [ "${#words[@]}" -gt 0 ]; do
    case "${words[0]}" in
      *=* | env | command | nohup | time | exec | nice) words=("${words[@]:1}") ;;
      *) break ;;
    esac
  done
  [ "${#words[@]}" -gt 0 ] || return 0
  word="${words[0]}"
  case "$word" in
    sudo) block "'sudo' runs commands as root. Run it without sudo, or ask the user to run it themselves." "sudo" ;;
    rm) check_rm "${words[@]:1}" ;;
    chmod)
      if has_flag '[0-7]777' "${words[@]:1}" || has_flag 777 "${words[@]:1}"; then
        block "'chmod 777' makes files writable by everyone. Use a narrower mode such as 755 or 644." "chmod-777"
      fi
      ;;
    git) check_git "${words[@]:1}" ;;
  esac
}

# curl or wget piped straight into a shell (this also covers 'sudo sh').
if printf '%s' "$plain" | grep -Eq '(curl|wget)[^|;&]*\|[[:space:]]*(sudo[[:space:]]+)?(ba|z|da)?sh([[:space:]]|$)'; then
  block "piping a download into a shell runs unreviewed code. Download the script to a file, read it, then run it." "pipe-to-shell"
fi

# rm is also judged with its quotes kept, so that rm -rf "$HOME" is still seen.
while IFS= read -r seg; do
  check_segment "$seg"
done < <(printf '%s\n' "$plain" | sed -E 's/[;&|]+/\n/g' | sed -E 's/^[[:space:]]+//')
while IFS= read -r seg; do
  case "$seg" in rm\ * | sudo\ rm\ *) check_segment "$seg" ;; esac
done < <(printf '%s\n' "$command" | sed -E 's/[;&|]+/\n/g' | sed -E 's/^[[:space:]]+//')
exit 0
