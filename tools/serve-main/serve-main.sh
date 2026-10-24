#!/usr/bin/env bash
# Serve `pnpm dev` from main and follow origin/main: when a PR merges, pull it,
# reinstall if dependencies changed, and restart the dev server.
# Start detached:  setsid nohup tools/serve-main/serve-main.sh >/dev/null 2>&1 &
# Stop:            kill "$(cat ~/.cache/caltrip/serve-main.pid)"
set -uo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
interval="${SERVE_MAIN_INTERVAL:-60}"
state="${XDG_CACHE_HOME:-$HOME/.cache}/caltrip"
log="$state/serve-main.log"
mkdir -p "$state"
cd "$repo" || exit 1

exec 9>"$state/serve-main.lock"
if ! flock -n 9; then
  echo "serve-main is already running (pid $(cat "$state/serve-main.pid" 2>/dev/null))." >&2
  exit 1
fi
echo $$ > "$state/serve-main.pid"
exec >>"$log" 2>&1

say() { echo "[serve-main $(date -u +%FT%TZ)] $*"; }

server=""
start_server() {
  # Own session, so stop_server can signal pnpm and Astro together. --ignore-lock
  # keeps Astro in the foreground: it backgrounds itself when it detects an agent.
  setsid pnpm --filter @caltrip/web dev --ignore-lock &
  server=$!
  say "dev server started (pgid $server) at $(git rev-parse --short HEAD)"
}
stop_server() {
  [ -n "$server" ] || return 0
  if kill -0 "$server" 2>/dev/null; then
    kill -TERM -- "-$server" 2>/dev/null
    for _ in $(seq 20); do kill -0 "$server" 2>/dev/null || break; sleep 0.5; done
    kill -KILL -- "-$server" 2>/dev/null
  fi
  wait "$server" 2>/dev/null
  server=""
}
trap 'stop_server; rm -f "$state/serve-main.pid"; say stopped; exit 0' INT TERM
trap 'stop_server' EXIT

update() {
  [ "$(git branch --show-current)" = main ] || { say "not on main; serving as is"; return 1; }
  [ -z "$(git status --porcelain --untracked-files=no)" ] || { say "uncommitted changes; serving as is"; return 1; }
  git fetch -q origin main || { say "fetch failed"; return 1; }
  local old new
  old="$(git rev-parse HEAD)"
  new="$(git rev-parse origin/main)"
  [ "$old" != "$new" ] || return 1
  git merge -q --ff-only origin/main || { say "main has diverged from origin/main; serving as is"; return 1; }
  say "pulled ${old:0:7}..${new:0:7}"
  if git diff --name-only "$old" "$new" | grep -qE '(^|/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|\.nvmrc)$'; then
    pnpm install --frozen-lockfile || say "pnpm install failed; restarting anyway"
  fi
  return 0
}

say "watching origin/main every ${interval}s from $repo"
update
start_server
while true; do
  # Sleep in the background so a stop signal is handled immediately.
  sleep "$interval" & wait $!
  if update; then
    stop_server
    start_server
  elif ! kill -0 "$server" 2>/dev/null; then
    say "dev server exited; restarting"
    wait "$server" 2>/dev/null
    start_server
  fi
done
