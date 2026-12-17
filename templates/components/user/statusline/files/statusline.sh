#!/usr/bin/env bash
# clonk status line. Reads Claude Code's status JSON on stdin; prints ONE row:
# repo (branch) | model + context bar | cost | +added/-removed | 5h | weekly (usage only for subscribers)
input=$(cat)
j() { jq -r "$1 // empty" <<<"$input" 2>/dev/null; }

dir=$(j '.workspace.current_dir'); [ -z "$dir" ] && dir=$(j '.cwd')
model=$(j '.model.display_name')
mid=$(j '.model.id')
# If the display name carries no version, derive it from the id (claude-opus-4-5 -> Opus 4.5).
if [ -n "$model" ] && [[ "$model" != *[0-9]* ]] && [[ "$mid" =~ ([0-9]+)[-.]([0-9]+)([^0-9]|$) ]]; then
  model="$model ${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
fi
cost=$(j '.cost.total_cost_usd')
added=$(j '.cost.total_lines_added'); removed=$(j '.cost.total_lines_removed')
ctx=$(j '.context_window.used_percentage')
h5=$(j '.rate_limits.five_hour.used_percentage')
wk=$(j '.rate_limits.seven_day.used_percentage')

# Sanitize anything that ends up on the terminal (strip control characters).
clean() { printf '%s' "$1" | tr -d '\000-\037\177'; }

repo=""; branch=""
if [ -n "$dir" ] && git -C "$dir" --no-optional-locks rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  repo=$(basename "$(git -C "$dir" --no-optional-locks rev-parse --show-toplevel)")
  branch=$(git -C "$dir" --no-optional-locks symbolic-ref --short -q HEAD || git -C "$dir" --no-optional-locks rev-parse --short HEAD)
fi
[ -z "$repo" ] && repo=$(basename "${dir:-.}")

RESET=$'\033[0m'; DIM=$'\033[2m'; BOLD=$'\033[1m'
color_for() { # percentage -> ANSI colour
  local p=${1%.*}; p=${p:-0}
  if [ "$p" -ge 80 ]; then printf '\033[31m'; elif [ "$p" -ge 50 ]; then printf '\033[33m'; else printf '\033[32m'; fi
}
bar() { # percentage, width -> smooth bar (eighth-block precision), filled part coloured, rest dim
  local p=${1%.*}; p=${p:-0}; local w=$2 i out="" eighths full part
  [ "$p" -gt 100 ] && p=100; [ "$p" -lt 0 ] && p=0
  eighths=$(( p * w * 8 / 100 )); full=$(( eighths / 8 )); part=$(( eighths % 8 ))
  local partial=("" "▏" "▎" "▍" "▌" "▋" "▊" "▉")
  out+="$(color_for "$p")"
  for ((i=0; i<full; i++)); do out+="█"; done
  local used=$full
  if [ "$part" -gt 0 ]; then out+="${partial[$part]}"; used=$((full+1)); fi
  out+="${RESET}${DIM}"
  for ((i=used; i<w; i++)); do out+="░"; done
  printf '%s' "${out}${RESET}"
}
sep=" ${DIM}|${RESET} "

# Everything goes on ONE row: repo (branch) | model ctx-bar | cost | +/- | 5h | wk
row="${BOLD}\033[33m$(clean "$repo")${RESET}"
row=$(printf '%b' "$row")
[ -n "$branch" ] && row+=" $(printf '\033[36m')($(clean "$branch"))${RESET}"
if [ -n "$model" ] || [ -n "$ctx" ]; then
  row+="${sep}"
  [ -n "$model" ] && row+="$(printf '\033[35m')$(clean "$model")${RESET}"
  [ -n "$ctx" ] && row+="${model:+ }$(bar "$ctx" 10) $(color_for "$ctx")${ctx%.*}%${RESET}"
fi
if [ -n "$cost" ]; then
  c=$(LC_ALL=C printf '%.2f' "$cost" 2>/dev/null) || c=$cost
  row+="${sep}\$${c}"
fi
if [ -n "$added$removed" ]; then
  row+="${sep}$(printf '\033[32m')+${added:-0}${RESET}/$(printf '\033[31m')-${removed:-0}${RESET}"
fi
[ -n "$h5" ] && row+="${sep}5h $(bar "$h5" 8) $(color_for "$h5")${h5%.*}%${RESET}"
[ -n "$wk" ] && row+="${sep}wk $(bar "$wk" 8) $(color_for "$wk")${wk%.*}%${RESET}"

printf '%s\n' "$row"
exit 0
