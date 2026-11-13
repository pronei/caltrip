# `services/live` — ingest and SSE (Go)

Static where it can be, live where it matters. One Go binary: poll 511, normalise, keep diffs, serve one resumable SSE stream per station or trip. The API, payloads, variables and validation rules in detail are in [`services/live/README.md`](../services/live/README.md); this spec is the contract and the decisions behind it.

## Behaviour

- Poll 511 GTFS-Realtime for Caltrain (`agency=CT`): trip updates, vehicle positions, service alerts. Each poll costs one request per feed. 511 allows 60 requests an hour per key (`RateLimit-Limit: 60`), so three feeds every 60 s (180 an hour) doesn't fit. `QUOTA_PER_HOUR` (default 60) widens `POLL_INTERVAL` until the polls fit, and the service logs a warning when it does: with the default quota it polls every 180 s. Exactly one instance runs in production, and keys are never rotated to get round the quota. When 511 grants more, set `QUOTA_PER_HOUR` to match and `POLL_INTERVAL=15s`.
- Validate each feed: it must parse as protobuf, its timestamps must be sane, and most of its trips must exist in the loaded GTFS (a handful of unknown trips are dropped and logged). A bad feed is dropped, and the last good one is kept and marked stale.
- Join to the schedule (the same compact JSON `packages/data` generates, read at startup) → `Departure[]` per station, a trip view per train, `VehiclePosition[]`, `Alert[]`; compute only the diffs between polls. Re-merge every `REFRESH_INTERVAL` (15 s) between polls, so statuses and `stale` follow the clock.
- Serve `GET /sse/station/{id}`, `GET /sse/trip/{train}` and `GET /sse/vehicles` (every placed train, for the map) as `text/event-stream` with `id:` on every event and `Last-Event-ID` resume (or `?lastEventId=`); `GET /now/station/{id}`, `GET /now/trip/{train}` and `GET /now/vehicles` for the first paint; `GET /healthz`. `pnpm live:dev` runs it on :8787 with CORS for the dev server.
- Every payload carries `asOf`, `stale: bool` (older than 90 s) and `source` (`"511"` or `"replay"`). Freshness is a metric; a feed 90 s stale pages. With polls 180 s apart, payloads are `stale: true` for part of every cycle. That label is accurate, and the cure is more quota, not a looser threshold.
- Alert targeting: an alert touches a station, train or route; the client intersects with its saved trips.

## Decisions

- **Without a key it replays.** With no `TRANSIT_511_API_KEY` (or with `LIVE_REPLAY=1`) the service loops recorded 511 polls on a virtual clock (`testdata/evening`, a Thursday commute, else `testdata/recorded`). The recordings are real 511 data, but not about now, so replayed values carry `provenance: "illustrative"` and `source: "replay"`.
- **Delays compare like with like.** Caltrain's timetable mostly publishes arrival = departure, while 511 predicts a departure 60 s after the arrival. Where no dwell is published, the predicted *arrival* is compared with the timetable; comparing the predicted departure would show every on-time train as +1.
- **No track.** GTFS-RT doesn't carry one, so no payload has `track`. Tracks shown anywhere in the app are illustrative until a source exists.
- **Schedule contract.** The service reads `packages/data/generated/caltrain.json`, the same file the web app builds from, so station ids, train numbers and times agree. It needs `tripId`, `calendarId`, `routeId` and station `platforms` (the GTFS child stops that GTFS-RT names) and the `calendars`; the README lists the keys. The Docker image bakes in that file (`SCHEDULE` build arg).
- **Trip streams.** Holiday trips (`M143`) are their regular train's number. A trip stream shows whichever trip with that number runs soonest, up to a week ahead.

## Shape

```
services/live/
  cmd/live/main.go     # config, quota guard, HTTP server, graceful shutdown
  internal/feed/       # 511 fetch (key never logged), protobuf decode, validation, replay
  internal/schedule/   # load packages/data/generated/caltrain.json; calendars; platform → station
  internal/merge/      # schedule + rt → departures, trips, positions, alerts; diffing
  internal/sse/        # broker, per-topic ring buffer for resume
  internal/server/     # poll loop, health, routes, CORS
  internal/otel/       # OpenTelemetry traces from poll to send, freshness metrics
  testdata/            # recorded 511 polls for tests and replay
  Dockerfile           # distroless, non-root, port 8080
```

Go 1.25 modules, no framework; `TRANSIT_511_API_KEY` from env; `-race` tests on merge and sse with recorded fixtures (`testdata/`). CI runs gofmt, vet, the `-race` tests and the image build. The web app's client (`@caltrip/data/live/browser`, in `packages/data/src/live/browser.ts`) consumes this; when the service can't be reached it shows the fixture scenario, labelled `source: "fixture"` and stale.
