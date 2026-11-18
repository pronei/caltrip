# `services/live` — ingest and SSE (Go)

Static where it can be, live where it matters. One Go binary: poll 511, normalise, keep diffs, serve one resumable SSE stream per station or trip. The API, payloads, variables and validation rules in detail are in [`services/live/README.md`](../services/live/README.md); this spec is the contract and the decisions behind it.

## Behaviour

- Poll 511 GTFS-Realtime for Caltrain (`agency=CT`): trip updates, vehicle positions, service alerts. Each poll of a feed costs one request, and 511 allows 60 requests an hour per key (`RateLimit-Limit: 60`). Each feed has its own interval: trip updates every 90 s, vehicle positions every 5 min, alerts every 10 min, 58 requests an hour (`POLL_TRIP_UPDATES`, `POLL_VEHICLE_POSITIONS`, `POLL_SERVICE_ALERTS`). `QUOTA_PER_HOUR` (default 60) stretches every interval by the same factor if the settings would cost more, and the service logs a warning when it does. Exactly one instance runs in production, and keys are never rotated to get round the quota. When 511 grants more, set `QUOTA_PER_HOUR` to match and shorten the intervals.
- Validate each feed: it must parse as protobuf, its timestamps must be sane, and most of its trips must exist in the loaded GTFS (a handful of unknown trips are dropped and logged). A bad feed is dropped, and the last good one is kept and marked stale.
- Join to the schedule (the same compact JSON `packages/data` generates, read at startup) → `Departure[]` per station, a trip view per train, `VehiclePosition[]`, `Alert[]`; compute only the diffs between polls. Re-merge every `REFRESH_INTERVAL` (15 s) between polls, so statuses and `stale` follow the clock.
- Serve `GET /sse/station/{id}`, `GET /sse/trip/{train}`, `GET /sse/vehicles` (every placed train, for the map) and `GET /sse/alerts` (every current and planned alert on the line, unfiltered, for the Alerts page and the header count) as `text/event-stream` with `id:` on every event and `Last-Event-ID` resume (or `?lastEventId=`); `GET /now/station/{id}`, `GET /now/trip/{train}`, `GET /now/vehicles` and `GET /now/alerts` for the first paint; `GET /healthz`. The alerts topic is built from the service-alerts copy the poller already holds, so it costs no 511 requests (58 an hour stays 58). `pnpm live:dev` runs it on :8787 with CORS for the dev server.
- Every payload carries `asOf`, `stale: bool` and `source` (`"511"` or `"replay"`). Staleness is judged per feed: a feed is stale when its next poll is 90 s overdue (its interval plus 90 s), its last poll was rejected, or it hasn't arrived. Station and trip views follow trip updates; the vehicles view follows vehicle positions; the alerts view follows service alerts (polled every 10 min, so current until 11.5 min after its last poll). So trip updates polled every 90 s are never marked stale between polls, and a feed that stops arriving is flagged 90 s after it was due. Freshness is a metric (`live.feed.stale`) and pages.
- Every stream gets a `heartbeat` event (the service's clock, no id) at once and every 15 s, inside Fly.io's 60 s proxy idle timeout. The browser client marks its view stale and reopens the stream when nothing has arrived for 45 s, and stops on `not-found` (an unknown station or train).
- Alert targeting: an alert touches a station, train or route (or names an elevator, `affects.elevators`, whose station is in `stationIds`); station and trip streams carry only the alerts that touch them, the alerts topic carries every one. The web app intersects the line's alerts with the rider's saved trip (`apps/web/src/lib/alerts.ts`).

## Decisions

- **Without a key it replays.** With no `TRANSIT_511_API_KEY` (or with `LIVE_REPLAY=1`) the service loops recorded 511 polls on a virtual clock (`testdata/evening`, a Thursday commute, else `testdata/recorded`). The recordings are real 511 data, but not about now, so replayed values carry `provenance: "illustrative"` and `source: "replay"`.
- **Delays compare like with like.** Caltrain's timetable mostly publishes arrival = departure, while 511 predicts a departure 60 s after the arrival. Where no dwell is published, the predicted *arrival* is compared with the timetable; comparing the predicted departure would show every on-time train as +1.
- **A position that contradicts the stop updates isn't served as a fix** (#122). 511's two feeds can disagree: on 2026-11-17 its vehicle position put train 162 at San Francisco, timestamped 4.5 min earlier by the vehicle, at the minute its trip updates had the train leaving South San Francisco. So each reported point is checked against 511's stop times at the moment of the fix: on a segment before a stop the train had left by then (2 min grace), or on or past one it hadn't reached, and more than 500 m from that stop. If it contradicts them, the service places the train from the stop times instead: between the last stop reached and the next by their expected times, as of the trip-updates copy (so it moves when trip updates arrive, every 90 s, like a fix), with `estimated: "stop-times"`, `provenance` still `"live"` (the times are 511's) and no bearing. If the stop times can't place it, the train has no position and clients show their timetable estimate. A point that agrees is served as before. In the recordings (`testdata/`, 217 reports in 17 polls) no position contradicts its stop updates; `TestRecordedPositionsAgreeWithStopUpdates` pins that. The check costs no 511 requests.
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

Go 1.25 modules, no framework; `TRANSIT_511_API_KEY` from env; `-race` tests on merge and sse with recorded fixtures (`testdata/`). CI runs gofmt, vet, the `-race` tests and the image build. The web app's client (`@caltrip/data/live/browser`, in `packages/data/src/live/browser.ts`) consumes this. When the service can't be reached it shows nothing by default, or the `fallback` it is given: the app passes this device's last live copy, always stale (`apps/web/src/lib/live.ts`); `loadFixtureView()` gives the fixture scenario, labelled `source: "fixture"` and stale, for development only (a lazy import, so production bundles don't carry it).

## Production (Fly.io)

One Machine of the app `caltrip-live` in `sjc` ([ADR 0001](adr/0001-live-hosting.md), accepted): `services/live/fly.toml`, deployed by `.github/workflows/deploy-live.yml` on pushes to `main` that touch the service or the schedule, with `--ha=false` so there is never a second poller. `auto_stop_machines = "off"`, restart `always`, a `/healthz` check, a connection limit sized for SSE, `ALLOWED_ORIGINS` for `caltrip.pages.dev` and its previews, and `REQUIRE_511_KEY=1`: without its key the service exits rather than replay recorded (illustrative) data. The key is a Fly secret. After each deploy the workflow checks there is one Machine and runs `scripts/sse-smoke.sh` through Fly's proxy (first event at once, heartbeats every 15 s unbatched, the stream open past the 60 s idle timeout). The web build reads `PUBLIC_LIVE_URL` (a repository variable, `https://caltrip-live.fly.dev`); unset, pages show the published schedule only. A built site accepts only `source: "511"`; replays show only on the dev server.
