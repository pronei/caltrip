# testdata

## `recorded/`

Five consecutive polls of the 511 GTFS-Realtime feeds for Caltrain (`agency=CT`): trip updates, vehicle positions and service alerts. Recorded 2026-10-24 05:46–05:50 UTC, which is Friday 2026-10-23, 10:46–10:50 PM Pacific, about 60 s apart, with `scripts/record.sh`. Each directory is one poll, named for when it was recorded.

These are real feeds, unmodified. Late on a Friday only a few trains are running. The alert feed was empty in every poll, so alert handling is tested with feeds built in code (`internal/merge/merge_test.go`). Those builders, like every delay invented in the tests, are labelled there as made up.

The service replays these when it has no API key. Replayed values are labelled `provenance: "illustrative"` and `source: "replay"`: real data, but not about now.

## The schedule

Tests and the service read `packages/data/generated/caltrain.json`, the schedule the web app uses (GTFS `feed_version` 20260922, valid 2026-01-31 to 2027-01-31). The recordings name trips and platforms by GTFS ids, so they stay valid as long as the feed keeps them.
