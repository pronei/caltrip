# testdata

## `bay/`

Every feed the service reads, recorded at the same instants by day: six polls, 75 s apart, Friday 2026-11-27 from 2:14 to 2:21 PM Pacific (22:14–22:21 UTC), the first six of the `record-feeds` workflow's run 46075338589 (`FEEDS=all scripts/record.sh 8 75`). Each directory holds Caltrain's `tripupdates.pb`, `vehiclepositions.pb` and `servicealerts.pb` (alerts fetched once and copied), 511's regional `regional-tripupdates.pb` and `regional-vehiclepositions.pb` (`agency=RG`), and BART's own `bart-tripupdates.pb`. Every request HTTP 200.

Real feeds, with one change: the regional files are trimmed by `go run ./cmd/feedstat trim` to the entities on a line `network.json` draws (no buses), 1.3 MB in all (the replay is held under 1.5 MB, so the run's last two polls were dropped). By day, so ferries sail (up to 6 with positions) and every system has its daytime count. It was the day after Thanksgiving, when Caltrain ran a holiday-modified timetable: its 7 trains are in the feed under their regular trip ids, and the service places them on the holiday twins that run (#208). The measurement is `docs/handoff/live-systems-measurement.md` › The daytime recording. This is the replay `pnpm live:dev`, `go run ./cmd/live` and the container use by default; replayed values are labelled `provenance: "illustrative"` and `source: "replay"`. Until WP21 it held the Wednesday 2026-11-25 11:17 PM recording (run 45774222898), which is in git history.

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
