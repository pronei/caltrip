# `services/live` — ingest and SSE (Go)

Static where it can be, live where it matters. One Go binary: poll 511, normalise, keep diffs, serve one resumable SSE stream per station or trip.

## Behaviour

- Poll 511 GTFS-Realtime for Caltrain (`agency=CT`): trip updates, vehicle positions, service alerts. Interval from `POLL_INTERVAL` (default 60 s to stay under 511's 60 req/hour quota across the three feeds; 15 s once a higher quota is granted).
- Validate each feed (protobuf parses, timestamps sane, trip ids exist in the loaded GTFS); a bad feed is dropped and the last good one kept, marked stale.
- Join to the schedule (the same compact JSON `packages/data` generates, read at startup) → `Departure[]` per station, `VehiclePosition[]`, `Alert[]`; compute only the diffs between polls.
- Serve `GET /sse/station/{id}` and `GET /sse/trip/{train}` as `text/event-stream` with `id:` on every event and `Last-Event-ID` resume; `GET /now/station/{id}` for the first paint; `GET /healthz`.
- Every payload carries `asOf` and `stale: bool` (older than 90 s). Freshness is a metric; a feed 90 s stale pages.
- Alert targeting: an alert touches a station, train or route; the client intersects with its saved trips.

## Shape

```
services/live/
  cmd/live/main.go
  internal/feed/       # 511 fetch + protobuf decode (gtfs-realtime bindings)
  internal/schedule/   # load packages/data/generated/caltrain.json
  internal/merge/      # schedule + rt → departures, positions, alerts; diffing
  internal/sse/        # broker, per-topic ring buffer for resume
  internal/otel/       # OpenTelemetry traces from poll to send
  Dockerfile
```

Go 1.25 modules, no framework; `TRANSIT_511_API_KEY` from env; `-race` tests on merge and sse with recorded fixtures (`testdata/`). The web app's `services/live` client (in `packages/data/src/live/`) consumes this; in dev without the service it replays the fixture scenario on a timer.
