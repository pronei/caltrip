# Handoff — `sacramento-live` thread

WP48 (#314), first milestone only.

## Shipped
- `.github/workflows/record-sacrt.yml`: run by hand on a weekday between 06:45 and 08:00 Pacific; an hour of SacRT's three feeds from 07:00 or later, one poll a minute, kept as the artifact `sacrt-recording-<run id>` for 30 days. No key.
- `services/live/scripts/record-sacrt.sh`: the recorder. It refuses an interval under 30 s and stops if SacRT refuses a request.
- `services/live/cmd/feedstat` `sacrt`: what a recording holds of routes `507` and `533`, printed in the run's summary.
- `docs/live-service.md` › SacRT's feeds: what is known so far.

## Stubbed or deferred
- **The fixture and the report.** They need two weekday recordings, which the owner starts after the merge. Then: commit the fixture from the artifacts, trimmed (a replay is held under 1.5 MB), and report each hour on #314.
- **Everything after the recording** waits for the owner's ruling on #314, and for WP46.

## Deviations from the spec
- One poll a minute, not the one every 30 seconds the brief allows: SacRT states no rate.
- The GTFS zip is recorded with the feeds, because a realtime trip may name no route and trip ids change with the timetable.
