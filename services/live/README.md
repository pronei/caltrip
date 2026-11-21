# live — ingest and SSE

One Go binary. It polls 511 GTFS-Realtime for Caltrain, validates each feed against the published schedule, joins the two, and serves one resumable Server-Sent Events stream per station or train. Payloads say how fresh they are (`asOf`, `stale`) and where every value came from (`provenance`). Spec: [`docs/live-service.md`](../../docs/live-service.md).

## Run it

From the repo root, for the web app (`pnpm dev` on :4321):

```sh
pnpm live:dev                         # :8787, CORS for localhost:4321; no key: replays testdata, labelled illustrative
curl localhost:8787/healthz
curl -N localhost:8787/sse/station/palo-alto
curl -N localhost:8787/sse/vehicles
curl -N localhost:8787/sse/alerts
pnpm live:test                        # go test -race ./... and gofmt
```

`pnpm live:dev` needs Go on the PATH (devboxes have it; see below); it doesn't read `apps/web/.env`, so it replays unless `TRANSIT_511_API_KEY` is exported. `LIVE_ADDR` and `ALLOWED_ORIGINS` override its defaults. The browser side is `@caltrip/data/live/browser` (`packages/data/README.md`).

Or directly:

```sh
cd services/live
go run ./cmd/live                     # :8080, any origin
```

Against 511 (the key lives in `apps/web/.env`, never in chat or git):

```sh
set -a; . ../../apps/web/.env; set +a
go run ./cmd/live                     # LIVE_REPLAY=1 forces replay even with a key
```

Go 1.25 (`go.mod` pins the toolchain). Devboxes have it: the boxes.dev Template's maintenance script installs the toolchain `go.mod` names, so there is nothing to install. On another machine, install Go from [go.dev/dl](https://go.dev/dl/). Any Go from 1.21 up downloads the pinned toolchain on first use, unless `GOTOOLCHAIN=local` is set. Tests: `go test -race ./...`. Container: `docker build -f services/live/Dockerfile -t caltrip-live .` from the repo root (distroless, non-root, port 8080).

| variable | default | |
| --- | --- | --- |
| `TRANSIT_511_API_KEYS` | — | one or more **authorized** keys, comma/space/newline separated; polled in round-robin, each within its own 60/hr. Absent (and no single key) → replay mode |
| `TRANSIT_511_API_KEY` | — | a single key; used only when `TRANSIT_511_API_KEYS` is unset |
| `PER_KEY_PER_HOUR` | `60` | each key's hourly request limit (511's per-key limit); a hard backstop — a key at its limit is skipped. Must be at least 1: the service refuses to start on 0 or less, which would turn off the limiter and the default quota with it |
| `KEY_RETIRE_AFTER` | `10` | 511 refusals in a row (401, 403 or 429) on one key before it leaves the rotation until restart; `0` never retires a key |
| `SENTRY_DSN` | — | Sentry project `caltrip-live`. When set: panics and errors as issues, traces of the `/now` requests (never `/sse/*` or `/healthz`), Warn and Error log lines as Sentry logs, and one event when a key is retired (its place in the list, never its value). Without it alerts are log lines only |
| `SENTRY_ENVIRONMENT` | `development` | `production` in `fly.toml`; production samples one trace in ten, elsewhere every trace |
| `SENTRY_TRACES_SAMPLE_RATE` | by environment | overrides the trace sample rate (0 to 1) |
| `SENTRY_RELEASE` | the build's commit, else `dev` | the deploy workflow passes the commit |
| `LIVE_REPLAY` | — | `1` replays even with a key (saves quota in dev) |
| `POLL_TRIP_UPDATES` | `45s` (replay `15s`) | each feed is polled on its own interval; one request per poll |
| `POLL_VEHICLE_POSITIONS` | `60s` (replay `15s`) | |
| `POLL_SERVICE_ALERTS` | `5m` (replay `15s`) | |
| `POLL_INTERVAL` | — | sets all three at once; the per-feed variables still win |
| `QUOTA_PER_HOUR` | `N × PER_KEY_PER_HOUR` | caps the *total* across all keys; if the three feeds' polls would cost more an hour, every interval is stretched by the same factor (and a warning logged). With one key this is 60, as before |
| `REFRESH_INTERVAL` | `15s` | re-merge between polls so statuses and `stale` follow the clock |
| `SCHEDULE_PATH` | `packages/data/generated/caltrain.json` (from the repo root or `services/live`) | |
| `REPLAY_DIR` | `testdata/evening` (Thursday commute), else `testdata/recorded` | |
| `LIVE_ADDR` / `PORT` | `:8080` | |
| `ALLOWED_ORIGINS` | `*` | comma-separated, for CORS |
| `SSE_RING` | `128` | events kept per topic for resume |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | — | enables OTLP/HTTP traces and metrics; standard `OTEL_*` variables apply |
| `LOG_FORMAT` | text | `json` in the container |

**Quota and keys.** 511 sends `RateLimit-Limit: 60` per key per hour. The owner has additional **authorized** keys — 511 was told by email that the service uses them and agreed, and will flag if limits are breached — so the service polls through several keys at once (`TRANSIT_511_API_KEYS`) in plain **round-robin**: an incrementing index mod N, picking the next key that still has budget this hour. Each feed's polls therefore spread evenly across the keys, so each key's rate is total/N, and a per-key limiter (`PER_KEY_PER_HOUR`, default 60) is the hard backstop that never lets one key exceed its own limit (a key at its limit is skipped, and a feed with no key available keeps its last good copy, as under a 429).

**Duplicate and failing keys.** A key listed more than once in `TRANSIT_511_API_KEYS` is used once (two entries would give it two hourly budgets); the start-up log says how many repeats were dropped, never which. When 511 refuses one key `KEY_RETIRE_AFTER` times in a row with 401, 403 or 429, that key is retired: it is skipped until the process restarts, an error is logged with its index, a Sentry event is raised if `SENTRY_DSN` is set, and `/healthz` shows it as `"retired": true` in `keyBudget`. A 200 clears the count; network errors and 5xx never count, since they say nothing about the key. The poll intervals are worked out once at start-up from the number of keys, so with a key retired the remaining keys reach their own hourly limit sooner and some polls are skipped (the feed keeps its last good copy and goes stale between them) until a restart with working keys. With every key retired nothing is sent.

This is authorized multi-key use kept within each key's own limit, not rate-limit evasion: every request is identical across keys (same URL shape, same `Accept` header, **no per-key `User-Agent`** or other header change), so 511 can plainly correlate the keys; there is no randomization, jitter or bursting. The way to poll faster is more authorized keys, or a higher per-key limit from 511 — never disguised traffic.

Each feed is polled on its own interval, by how fast it changes and how much riders lean on it: trip updates (the delays and expected times on every board) every 45 s, vehicle positions (the map) every 60 s, alerts every 5 min. That is 80 + 60 + 12 = 152 requests an hour (`server.DefaultIntervals`, checked by `TestDefaultIntervalsFitThePerKeyBudget`), which fits inside ~0.9 of the budget from three keys up (3 keys → 180/hr budget, ~51/hr per key). `QUOTA_PER_HOUR` (default N×`PER_KEY_PER_HOUR`) caps the total and stretches every interval by the same factor if the settings would cost more; with a single key that cap is 60, so the defaults widen back to a one-key rate. Exactly one instance runs. `/healthz` shows each feed's interval and hourly cost, the number of keys, and each key's used/remaining this hour (by index — never the key value).

**Staleness is judged per feed.** A feed's copy is expected to be up to one interval old just before its next poll, so it is stale only once that poll is 90 s overdue (`merge.StaleAfter` past the interval), or its last poll was rejected, or it hasn't arrived. Trip updates polled every 90 s are therefore current up to 180 s old and never flagged between polls.

## API

| route | |
| --- | --- |
| `GET /sse/station/{id}` | `text/event-stream` for a station (`palo-alto`, `san-jose-diridon`, … the schedule's station ids) |
| `GET /sse/trip/{train}` | `text/event-stream` for a train number (`526`) |
| `GET /now/station/{id}` | the station's current view as JSON, for the first paint; `X-Last-Event-ID` header carries the id it corresponds to |
| `GET /now/trip/{train}` | same for a train |
| `GET /sse/vehicles` | `text/event-stream` of every train 511 places, for the map |
| `GET /now/vehicles` | same as JSON |
| `GET /sse/alerts` | `text/event-stream` of every current and planned alert on the line, unfiltered (the Alerts page, the header count) |
| `GET /now/alerts` | same as JSON |
| `GET /healthz` | per-feed `asOf`, age, `stale`, last error, poll and rejection counts, `RateLimit-Remaining`; the key count and each key's used/remaining this hour (by index, never the value); `status: ok | degraded`. Always 200 while the process runs |

Unknown station or train → 404 on `/now`, and on `/sse` a 200 stream with one `not-found` event (EventSource can't read a failed response's status, so this is how the client learns to stop retrying). `/now` before the first poll → 503.

### Events

Every event except `heartbeat` and `not-found` has an `id:`. Ids are `<process epoch>-<sequence>`, per topic. `EventSource` reconnects with `Last-Event-ID`; clients that can't set it may pass `?lastEventId=`. If the id is still in the topic's ring the stream replays exactly the events missed. Otherwise (too old, another process, garbage) it starts with a `snapshot`. To go from first paint to live without a gap, open the stream with the `X-Last-Event-ID` from `/now`.

| event | data | client does |
| --- | --- | --- |
| `snapshot` | the full view (below) | replace what it holds. Also sent mid-stream when a train's run changes day, or when a replay loops |
| `patch` | header + `departures` / `alerts` / `stops` / `vehicles` (the alerts topic: `alerts` only) as `{upsert: [...], remove: [keys]}`; trip `status` and `position` when they changed (`position: null` = no longer reported) | upsert by key (departures and vehicles: `train`, alerts: `id`, stops: `stationId`), remove keys, take the header, re-sort departures by `scheduledAt` then train, vehicles by train |
| `freshness` | header only | update `asOf` / `stale` |
| `heartbeat` | `{"now": "…Z"}`, the service's clock (a replay's virtual one); no `id` | note the stream is alive; line countdowns up with `now` |
| `not-found` | `{"status": 404, "error": "unknown station atlantis"}`; no `id`, then the stream ends | stop; don't retry |

A `heartbeat` goes out as soon as the backlog is sent and every 15 s after (`sse.Heartbeat`), on every stream. It keeps idle streams open through proxies (Fly.io's closes connections idle for 60 s), and unlike a comment line EventSource surfaces it, so the browser client (`@caltrip/data/live/browser`) marks its view stale and reopens the stream when nothing at all has arrived for 45 s.

### Payloads

Every payload carries the header `{ asOf, stale, source }`:

- `asOf` is the publish time of the feed the view's values come from: trip updates for station and trip views, vehicle positions for the vehicles view, service alerts for the alerts view. `null` before that feed has arrived.
- `stale` is that feed's staleness (above): more than 90 s past its next poll, its last poll rejected, or not arrived yet. So the alerts view, polled every 10 min, is current until 11.5 min after its last poll; alerts never hold a board back. `/healthz` reports every feed.
- `source` is `"511"` or `"replay"`.

Station view:

```jsonc
{ "asOf": "2026-10-24T05:46:24Z", "stale": false, "source": "511", "station": "san-francisco",
  "departures": [{ "train": "172", "service": "local", "direction": "sb", "destination": "tamien",
                   "departs": "22:55", "scheduledAt": "2026-10-23T22:55:00-07:00",
                   "expectedAt": "2026-10-23T22:55:00-07:00", "delayMinutes": 0,
                   "status": "scheduled", "provenance": "live" }],
  "alerts": [] }
```

`departures` covers 45 minutes back to 4 hours ahead, without a terminus's arrivals. `status` is `scheduled | boarding | departed | cancelled`. `expectedAt` and `delayMinutes` are present only when 511 says something about the train. Departure fields follow `Departure` in `docs/data.md`, plus `direction`, `destination`, `scheduledAt` and `expectedAt`. There is no `track`: GTFS-RT doesn't carry it.

Trip view: `train, service, direction, serviceDate, runsToday, status (scheduled | running | finished | cancelled | not-running), stops[{stationId, departs, arrives?, scheduledAt, expectedAt?, delayMinutes?, status (upcoming | departed | skipped | cancelled), provenance}], position, alerts`. When the train doesn't run today it shows the next day it runs, within a week.

`position` is `VehiclePosition` from `docs/data.md`: `train, service, direction, lat, lon, bearing?, between: [stationId, stationId], fraction, asOf, provenance, estimated?` (`service` and `direction` added so the map can draw a train without the schedule).

Vehicles view: the header plus `vehicles`, one `VehiclePosition` per train 511 currently places, in train order. A train that stops reporting is removed. `between` is the segment 511 implies (the stop before the first stop it still predicts), else the segment nearest the reported point. `asOf` is the vehicle's own timestamp for its fix.

**When 511's position contradicts its stop updates** (#122): the reported point lies on a segment before a stop the trip updates say the train had left at the fix's time (expected time more than 2 min before it), or on or past a stop it hadn't reached (more than 2 min after), and more than 500 m from that stop. Then the point isn't served. The train is placed from 511's stop times instead, and says so:

```jsonc
{ "train": "162", "service": "local", "direction": "sb", "lat": 37.61518, "lon": -122.39923,
  "between": ["san-bruno", "millbrae"], "fraction": 0.5, "asOf": "2026-11-18T04:43:30Z",
  "provenance": "live", "estimated": "stop-times" }
```

- `between` is the last stop the train had reached and the next (skipped stops left out) at `asOf`, and `fraction` the share of the time between their expected times gone. Before its first stop it is at that stop (`fraction` 0); after its last, at the terminus (1).
- `asOf` is the trip-updates copy's time, not now, so the estimate moves only when trip updates arrive (every 90 s), as a fix moves only when vehicle positions do.
- `lat`/`lon` are on the straight line between the two stations; there is no `bearing`.
- A stop 511 no longer lists counts at its timetable time moved by 511's delay at the first stop it still predicts.
- If 511's stop times can't place the train (fewer than two stops with a time), it has no position: absent from the vehicles view, `position: null` on its trip.
- The same contradicted point is not used to call a train `boarding`.

A position that agrees is served exactly as before, with no `estimated` key. Old clients that don't know the key read an estimate as one of 511's positions: placed where 511's stop times put it, not where the contradicted point was.

Alerts view: the header plus `alerts`, every current and planned alert on the line by id, whatever it names (station views and trip views carry only the alerts that touch them). An empty feed is `"alerts": []`; 511 often has none. It is built from the service-alerts copy the poller already holds: the topic costs no 511 requests.

Alerts: `id, severity (minor | major | planned | info — the AlertCard vocabulary), title, body, effect?, href?, affects {stationIds, trainNumbers, routeIds, agencyWide?}, startsAt, endsAt?, provenance`.

- `elevators` is `[{id, stationId, name}]` when the alert names an elevator as its stop (511's accessibility alerts: `SMT-01-NB`, "San Mateo Northbound"); the station is in `stationIds` too.
- An alert that hasn't started yet is `planned`.
- Ended alerts are dropped.
- Alerts are targeted, so a client intersects `affects` with its saved trips. A station stream carries alerts that touch the station, any train in its departures, those trains' routes, or the whole agency. A trip stream carries alerts that touch the train, its route, any of its stations, or the whole agency.

### Data honesty

- `provenance: "schedule"`: from the published GTFS, no realtime said otherwise.
- `"live"`: from 511, joined to the schedule.
- `"illustrative"`: from a replayed recording. The data is real, but it isn't about now.
- A position with `estimated: "stop-times"` is placed from 511's expected stop times, not a GPS fix (above). Its `provenance` says where the times came from (`"live"`, or `"illustrative"` in a replay).
- Delays compare like with like. Caltrain's timetable publishes arrival = departure at most stops, while 511 predicts a departure one minute after the arrival. So without a published dwell, the delay is the predicted arrival against the timetable. Otherwise every on-time train would show +1.
- Stops 511 doesn't mention take the delay of the last stop it did. Stops before the first one it predicts have been passed.

## Validation

A feed is rejected, and the last good copy kept and marked stale, when any of these hold:

- it doesn't parse as GTFS-RT
- its header timestamp is missing, more than 5 min ahead, more than an hour old, or older than the last good copy
- it is `DIFFERENTIAL`
- most of its trip-bearing entities name trips the loaded schedule doesn't have (the schedule and the feed are out of step)

A handful of unknown trips are dropped and logged; the rest of the feed is used.

## Schedule contract

The service reads the compact JSON that `packages/data` generates from the published GTFS (`packages/data/generated/caltrain.json`, regenerated by `pnpm --filter @caltrip/data gtfs`), so the service and the web app agree on station ids, train numbers and times. The Docker image bakes in the same file. Of its keys the service uses:

```jsonc
{ "timezone": "America/Los_Angeles", "feed": { "version": "20260922" },
  "stations": [{ "id": "palo-alto", "gtfsId": "palo_alto", "name": "Palo Alto", "short": "Palo Alto", "zone": 3,
                 "lat": 37.44, "lon": -122.16, "express": true,
                 "platforms": { "nb": "70171", "sb": "70172" } }],         // GTFS child stops; RT names these
  "calendars": { "72982": { "days": [true,true,true,true,true,false,false], // Monday first
                            "start": "20260131", "end": "20270131", "added": [], "removed": ["20261126"] } },
  "trains": [{ "number": 526, "tripId": "526", "calendarId": "72982", "routeId": "Express",
               "service": "express", "direction": "sb",
               "stops": [{ "stationId": "san-francisco", "departs": "18:20" }] }] }  // HH:MM, past 24:00 after midnight
```

- `tripId` defaults to `number`; GTFS-RT names trips by it.
- Holiday trips (`tripId` `M101`) print as their regular train's number. A number can have several trains, and only one runs on a given day; a trip stream shows whichever runs soonest.
- A calendar with empty `start`/`end` runs only on its `added` dates.
- `arrives` is present only when it differs from `departs`.
- `routes`, `shapes` and `fares` are ignored.

## Observability

Traces go from poll to send. Each poll is a root span `poll` with children `fetch <feed>`, `validate <feed>`, `merge` and `publish`. Every `sse.send` that delivers one of its events is a child of `publish`.

Metrics:

- `live.feed.age` (s, per feed): **page when it is above 90**
- `live.feed.stale` (0/1, per feed)
- `live.feed.polls` (by `feed`, `result` = ok | rejected | error)
- `live.511.ratelimit.remaining`
- `live.sse.clients`
- `live.sse.events`
- `live.sse.dropped`: clients that fell 32 events behind; they reconnect and resume

## Layout

```
cmd/live/            main: config, quota guard, HTTP server, graceful shutdown
internal/feed/       511 fetch (key never logged), protobuf decode, validation, replay on a virtual clock
internal/schedule/   load the schedule; service calendars; platform → station
internal/merge/      schedule + RT → departures, trips, positions, alerts; diffs
internal/sse/        broker with a per-topic ring for resume; the stream handler
internal/server/     poll loop, health, routes, CORS
internal/otel/       OTLP setup
scripts/record.sh    record polls into testdata/recorded (OUT= for another directory)
testdata/            recorded feeds (see testdata/README.md)
```
