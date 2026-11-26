#!/usr/bin/env bash
# Record N polls of the three 511 Caltrain GTFS-RT feeds into testdata/recorded,
# one directory per poll, INTERVAL seconds apart. Each poll is three requests
# against the key's hourly quota (60 by default), so keep N * 3 well under it.
#
#   set -a; . ../../apps/web/.env; set +a
#   scripts/record.sh 5 60
#   OUT=testdata/evening scripts/record.sh 12 60   # another directory
#
# FEEDS=all records every feed the live service reads, at the same instants:
# per poll tripupdates.pb and vehiclepositions.pb (agency CT),
# regional-tripupdates.pb and regional-vehiclepositions.pb (agency RG, every
# operator) and bart-tripupdates.pb (BART's own feed, no key). Service alerts
# are fetched in the first poll only and copied into the rest. That is
# 4 * N + 1 requests: N=8 is 33. They go round the authorized keys in
# TRANSIT_511_API_KEYS (or a TRANSIT_511_API_KEY holding several, separated
# by commas or spaces) in plain round-robin, identical but for api_key, as
# the service does. The keys are also the service's, which spends about 30
# an hour on each, so FEEDS=all refuses to run on fewer than two: 33 on one
# key would take it past its 60. A refusal from 511 stops the recording;
# nothing is retried.
#
#   FEEDS=all OUT=testdata/bay scripts/record.sh 8 75
set -euo pipefail
if [[ -n ${TRANSIT_511_API_KEYS:-} ]]; then TRANSIT_511_API_KEY=$TRANSIT_511_API_KEYS; fi
: "${TRANSIT_511_API_KEY:?set TRANSIT_511_API_KEY (see apps/web/.env)}"
n=${1:-5}
interval=${2:-60}
root=$(cd "$(dirname "$0")/.." && pwd)
out=${OUT:-testdata/recorded}
[[ $out = /* ]] || out="$root/$out"
bart_url=${BART_FEED_URL:-https://api.bart.gov/gtfsrt/tripupdate.aspx}

# The keys, each once, in the order given. Never printed.
mapfile -t keys < <(tr ', \t' '\n\n\n' <<<"$TRANSIT_511_API_KEY" | awk 'NF && !seen[$0]++')
next=0
if [[ ${FEEDS:-} = all ]]; then
  echo "511 keys: ${#keys[@]}, used in round-robin"
  if ((${#keys[@]} < 2)); then
    echo "FEEDS=all needs at least two authorized keys: 4 * N + 1 requests on one key the service also polls would pass its 60 an hour" >&2
    exit 1
  fi
fi

# get511 FILE FEED AGENCY: one request on the next key; anything but 200 stops the recording.
get511() {
  local code key=${keys[next % ${#keys[@]}]}
  next=$((next + 1))
  code=$(curl -sS -o "$1" -w '%{http_code}' \
    "https://api.511.org/transit/$2?api_key=$key&agency=$3")
  echo "$1 $2 agency=$3 key #$(((next - 1) % ${#keys[@]})) HTTP $code"
  if [[ $code != 200 ]]; then
    echo "511 answered $code; stopping (nothing is retried)" >&2
    exit 1
  fi
}

first=""
for ((i = 1; i <= n; i++)); do
  dir="$out/$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "$dir"
  if [[ ${FEEDS:-} = all ]]; then
    get511 "$dir/tripupdates.pb" tripupdates CT
    get511 "$dir/vehiclepositions.pb" vehiclepositions CT
    get511 "$dir/regional-tripupdates.pb" tripupdates RG
    get511 "$dir/regional-vehiclepositions.pb" vehiclepositions RG
    code=$(curl -sS -o "$dir/bart-tripupdates.pb" -w '%{http_code}' "$bart_url" || true)
    echo "$dir bart-tripupdates HTTP $code"
    [[ $code = 200 ]] || rm -f "$dir/bart-tripupdates.pb"
    if [[ -z $first ]]; then
      get511 "$dir/servicealerts.pb" servicealerts CT
      first=$dir
    else
      cp "$first/servicealerts.pb" "$dir/servicealerts.pb"
    fi
  else
    for feed in tripupdates vehiclepositions servicealerts; do
      code=$(curl -sS -o "$dir/$feed.pb" -w '%{http_code}' \
        "https://api.511.org/transit/$feed?api_key=$TRANSIT_511_API_KEY&agency=CT")
      echo "$dir $feed HTTP $code"
    done
  fi
  if ((i < n)); then sleep "$interval"; fi
done
