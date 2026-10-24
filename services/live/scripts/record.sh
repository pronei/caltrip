#!/usr/bin/env bash
# Record N polls of the three 511 Caltrain GTFS-RT feeds into testdata/recorded,
# one directory per poll, INTERVAL seconds apart. Each poll is three requests
# against the key's hourly quota (60 by default), so keep N * 3 well under it.
#
#   set -a; . ../../apps/web/.env; set +a
#   scripts/record.sh 5 60
set -euo pipefail
: "${TRANSIT_511_API_KEY:?set TRANSIT_511_API_KEY (see apps/web/.env)}"
n=${1:-5}
interval=${2:-60}
out=$(cd "$(dirname "$0")/.." && pwd)/testdata/recorded
for ((i = 1; i <= n; i++)); do
  dir="$out/$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "$dir"
  for feed in tripupdates vehiclepositions servicealerts; do
    code=$(curl -sS -o "$dir/$feed.pb" -w '%{http_code}' \
      "https://api.511.org/transit/$feed?api_key=$TRANSIT_511_API_KEY&agency=CT")
    echo "$dir $feed HTTP $code"
  done
  if ((i < n)); then sleep "$interval"; fi
done
