# Handoff — `live` thread

Harvested verbatim from the thread's pull-request descriptions on 2026-10-24. Source material for pass 2; move anything still true into the specs and delete this file at the end of the pass.


## PR #13

Implements `services/live` from `docs/live-service.md`. It is a single Go 1.25 binary that:

- polls 511 GTFS-RT for Caltrain (trip updates, vehicle positions, alerts) and validates each feed
- joins the feeds to the schedule and computes the diff between polls
- serves one resumable SSE stream per station or train, plus `/now` and `/healthz`
- exports OpenTelemetry traces from poll to SSE send, plus freshness metrics
- builds as a distroless, non-root image

Without `TRANSIT_511_API_KEY` it replays recorded feeds on a looping clock.

The API, event semantics, client algorithm, schedule contract and data-honesty rules are in `services/live/README.md`.

### Decisions that differ from the spec, and why

- **Quota.** 511 sends `RateLimit-Limit: 60` per hour. Three feeds every 60 s is 180 requests an hour, so the spec's default can't work. `QUOTA_PER_HOUR` (default 60) widens the interval to fit, which is 180 s by default, and logs a warning when it does. With polls 180 s apart, payloads are `stale: true` for part of each cycle. That label is accurate. The fix is a higher quota from 511, then `QUOTA_PER_HOUR=…` and `POLL_INTERVAL=15s`.
- **Schedule JSON.** `packages/data/generated/caltrain.json` doesn't exist yet. The README specifies the shape the service reads: `Station`/`Train` from `docs/data.md`, plus `tripId`, `serviceId`, `route`, station `platforms` (the GTFS child stops that GTFS-RT names) and `services` calendars. `cmd/schedule-json` builds that shape from the real 511 GTFS. A generated copy in `testdata/schedule` is the default until the data thread lands, both for `go run` and for the Docker `SCHEDULE` build arg. **@data thread:** please emit these keys, or tell me what you chose and I'll adapt.
- **Replay is labelled illustrative.** The recordings are real 511 polls from Fri 2026-10-23, 22:46–22:50 PT, but they aren't about now. Replayed values carry `provenance: "illustrative"` and `source: "replay"`.
- **Delays compare like with like.** Caltrain's timetable mostly has arrival = departure, while 511 predicts a departure 60 s after the arrival. Where no dwell is published, the predicted arrival is compared with the timetable. Comparing the predicted departure would show every on-time train as +1.
- **Additions:** `GET /now/trip/{train}`, and `internal/server` (the poll loop and routes) to keep `main` thin. There's no `track`, because GTFS-RT doesn't carry it.

### Testing

- `go test -race ./...` covers:
  - the merge against all recorded polls, plus a test that applying every patch reproduces the next snapshot
  - the design scenario (526 then 154 +4 then 428 from SF at 17:57 on 2026-10-22; 154 reaches Palo Alto around 7:18)
  - cancellations, skipped stops, boarding, stale and rejected feeds, alert targeting, very late trains, early cancellations
  - SSE resume edge cases, slow-client drop, heartbeat, concurrent publish/subscribe
  - validation, and that the API key never appears in errors
  - an end-to-end run where a bad feed keeps the last good copy, marked stale
- Ran it against live 511: one poll, all three feeds fresh, departures joined with `provenance: live`, and the key absent from the logs.
- The live run caught a deadlock (the `RateLimit-Remaining` callback ran under the poll lock). A review pass found three data-honesty bugs and a `/healthz` stall. All are fixed, each with a test that fails on the code before the fix.
- `pnpm build && pnpm check` are green.
- Docker isn't available on the devbox, so the image build is only exercised by the new `live` CI job, alongside gofmt, vet and the `-race` tests.

### Follow-ups

- Switch the Docker `SCHEDULE` default to `packages/data/generated/caltrain.json` once it lands.
- Record a busier weekday-evening replay; the current one is five quiet late-night polls with an empty alert feed.
- Maybe add a vehicles stream for the map thread. Positions are currently only in trip streams.
