#!/usr/bin/env bash
# Record N polls of SacRT's three GTFS-Realtime feeds, INTERVAL seconds apart,
# one directory per poll, and SacRT's GTFS zip once beside them: a realtime
# trip may name no route, and only the zip of the same week knows its id.
# No key: the feeds are SacRT's own, not 511's.
#
#   OUT=/tmp/sacrt scripts/record-sacrt.sh 60 60   # an hour, a poll a minute
#
# SacRT states no polling rate, so an interval under 30 s is refused. A feed
# that fails is noted in polls.tsv and left out of that poll; the recording
# goes on. A refusal (401, 403 or 429) stops it. Nothing is retried.
set -euo pipefail
n=${1:-60}
interval=${2:-60}
out=${OUT:?set OUT to a directory for the recording}
base=${SACRT_FEED_URL:-https://bustime.sacrt.com/gtfsrt}
gtfs=${SACRT_GTFS_URL:-https://apps.sacrt.com/gtfs/srtd/google_transit.zip}
if ((interval < 30)); then
  echo "an interval of $interval s is too fast: 30 s at least" >&2
  exit 1
fi
mkdir -p "$out"
log="$out/polls.tsv"
printf 'poll\tfeed\tstatus\tbytes\n' >"$log"

curl -sSfL --max-time 120 -o "$out/google_transit.zip" "$gtfs"

# get DIR FILE FEED: one request. The names are the ones a replay reads.
get() {
  local code file="$1/$2.pb"
  code=$(curl -sS --max-time 20 -o "$file" -w '%{http_code}' "$base/$3") || code="failed ($code)"
  [[ $code = 200 ]] || rm -f "$file"
  printf '%s\t%s\t%s\t%s\n' "$(basename "$1")" "$3" "$code" "$(stat -c %s "$file" 2>/dev/null || echo 0)" | tee -a "$log"
  case $code in # a refusal whose body was cut off still counts
  401 | 403 | 429 | "failed (401)" | "failed (403)" | "failed (429)")
    echo "SacRT answered $code; stopping" >&2
    exit 1
    ;;
  esac
}

due=0
for ((i = 0; i < n; i++)); do
  # A whole interval from the last poll's start: a slow poll puts the rest back, and none catches up in a burst.
  wait=$((due - $(date +%s)))
  if ((wait > 0)); then sleep "$wait"; fi
  due=$(($(date +%s) + interval))
  dir="$out/$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "$dir"
  get "$dir" vehiclepositions vehicles
  get "$dir" tripupdates trips
  get "$dir" servicealerts alerts
done
