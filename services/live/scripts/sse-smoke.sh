#!/usr/bin/env bash
# Checks services/live through whatever sits in front of it (Fly.io's proxy in production):
#   - /healthz answers 200 and says where the data comes from;
#   - an SSE stream sends its first event at once and a heartbeat every ~15 s, as they happen (a proxy that
#     buffers or batches would deliver them late and together);
#   - the stream stays open past 60 s, Fly's proxy idle timeout.
# Usage: scripts/sse-smoke.sh https://caltrip-live.fly.dev [seconds, default 75] [stream, default /sse/station/san-francisco]
#   e.g. scripts/sse-smoke.sh http://localhost:8787 75 /sse/alerts
set -euo pipefail
base=${1:?usage: sse-smoke.sh BASE_URL [seconds] [stream path]}
base=${base%/}
secs=${2:-75}
path=${3:-/sse/station/san-francisco}

health=$(curl -fsS --max-time 10 "$base/healthz")
echo "stream: $path"
echo "healthz: $(jq -c '{status, source, requestsPerHour, feeds: (.feeds | map_values({everySeconds, ageSeconds, stale}))}' <<<"$health")"

log=$(mktemp)
start=$(date +%s.%N)
# Each event line, stamped with when it arrived. curl exits 28 at --max-time: that is the plan.
curl -sSN --max-time "$secs" -H 'Accept: text/event-stream' "$base$path" |
  while IFS= read -r line; do
    case $line in event:*) printf '%s %s\n' "$(date +%s.%N)" "${line#event: }" ;; esac
  done >"$log" || true

awk -v start="$start" -v secs="$secs" '
  { t = $1 - start; printf "  %6.1f s  %s\n", t, $2; if (NR == 1) first = t; if (NR > 1 && t - prev > gap) gap = t - prev; prev = t; if ($2 == "heartbeat") hb++ }
  END {
    ok = 1
    if (NR == 0) { print "FAIL: no events"; exit 1 }
    if (first > 5) { print "FAIL: first event after " first " s"; ok = 0 }
    if (gap > 25) { print "FAIL: " gap " s between events (buffered or batched?)"; ok = 0 }
    if (prev < secs - 25) { print "FAIL: stream went quiet or closed at " prev " s"; ok = 0 }
    if (hb < int(secs / 15) - 1) { print "FAIL: " hb " heartbeats in " secs " s"; ok = 0 }
    if (!ok) exit 1
    printf "OK: %d events, %d heartbeats, longest gap %.1f s, open %.0f s\n", NR, hb, gap, prev
  }' "$log"
