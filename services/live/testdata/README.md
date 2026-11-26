# testdata

## `bay/`

Every feed the service reads, recorded at the same instants: eight polls, 75 s apart, Wednesday 2026-11-25 from 11:17 to 11:27 PM Pacific (2026-11-26 07:17–07:27 UTC), by the `record-feeds` workflow (`FEEDS=all scripts/record.sh 8 75`). Each directory holds Caltrain's `tripupdates.pb`, `vehiclepositions.pb` and `servicealerts.pb` (alerts fetched once and copied), 511's regional `regional-tripupdates.pb` and `regional-vehiclepositions.pb` (`agency=RG`), and BART's own `bart-tripupdates.pb`. 33 requests to 511, round-robin over the authorized keys; every one HTTP 200.

Real feeds, with one change: the regional files are trimmed by `go run ./cmd/feedstat trim` to the entities on a line `network.json` draws (no buses), 876 KB in all. Late evening, so fewer trains than by day and no ferries. The measurement is `docs/handoff/live-systems-measurement.md`. This is the replay `pnpm live:dev`, `go run ./cmd/live` and the container use by default; replayed values are labelled `provenance: "illustrative"` and `source: "replay"`.

## `evening/`

Twelve consecutive polls of the same three feeds, recorded Thursday 2026-10-29 from 5:50 to 6:01 PM Pacific (2026-10-30 00:49–01:01 UTC), about 60 s apart, with `OUT=testdata/evening scripts/record.sh 12 60`. That is 36 requests, inside the key's 60 an hour. Every request returned HTTP 200.

These are real feeds, unmodified, from the weekday-evening peak: 20–22 trip updates and 14–16 vehicles in each poll, and one real alert (San Mateo's northbound elevator out of service, which names the elevator id `SMT-01-NB` as its stop). The minute matches the fixture scenario's 5:57 PM on a weekday, a week later. It was the default replay before `bay/`, and is the fallback when `bay/` is missing. Replayed values are labelled `provenance: "illustrative"` and `source: "replay"`.

## `recorded/`

Five consecutive polls of the 511 GTFS-Realtime feeds for Caltrain (`agency=CT`): trip updates, vehicle positions and service alerts. Recorded 2026-10-24 05:46–05:50 UTC, which is Friday 2026-10-23, 10:46–10:50 PM Pacific, about 60 s apart, with `scripts/record.sh`. Each directory is one poll, named for when it was recorded.

These are real feeds, unmodified. Late on a Friday only a few trains are running. The alert feed was empty in every poll, so alert handling is tested with feeds built in code (`internal/merge/merge_test.go`). Those builders, like every delay invented in the tests, are labelled there as made up.

The tests that pin exact values use these. The service replays them only when `testdata/evening` is missing. Replayed values are labelled `provenance: "illustrative"` and `source: "replay"`: real data, but not about now.

## The schedule

Tests and the service read `packages/data/generated/caltrain.json`, the schedule the web app uses (GTFS `feed_version` 20260922, valid 2026-01-31 to 2027-01-31). The recordings name trips and platforms by GTFS ids, so they stay valid as long as the feed keeps them.

## `traffic/`

The hand-built flow tile the traffic tests decode, and the illustrative sample a replay serves. Neither came from TomTom; see `traffic/README.md`.
