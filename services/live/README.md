# live — ingest and SSE

One Go binary. It polls 511 GTFS-Realtime for Caltrain, validates each feed against the published schedule, joins the two, and serves one resumable Server-Sent Events stream per station or train. It also reads 511's regional feed (every Bay Area operator in one response) and BART's own keyless stop-time feed, and serves two views of every system the map draws: `network` (every train on its line) and `connections/<station>` (the next departures of each system a Caltrain station connects to). It also sends riders' departure reminders as Web Push messages ([Reminders](#reminders)). Payloads say how fresh they are (`asOf`, `stale`) and where every value came from (`provenance`, and for a position or departure `source`). Spec: [`docs/live-service.md`](../../docs/live-service.md).

## Run it

From the repo root, for the web app (`pnpm dev` on :4321):

```sh
pnpm live:dev                         # :8787, CORS for localhost:4321; no key: replays testdata, labelled illustrative
curl localhost:8787/healthz
curl -N localhost:8787/sse/station/palo-alto
curl -N localhost:8787/sse/vehicles
curl -N localhost:8787/sse/alerts
curl localhost:8787/now/network       # every system's trains (replay: testdata/bay)
curl localhost:8787/now/connections/millbrae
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

Go 1.27 (`go.mod` pins the toolchain). Devboxes have it: the boxes.dev Template's maintenance script installs the toolchain `go.mod` names, so there is nothing to install. On another machine, install Go from [go.dev/dl](https://go.dev/dl/). Any Go from 1.21 up downloads the pinned toolchain on first use, unless `GOTOOLCHAIN=local` is set. Tests: `go test -race ./...`. Container: `docker build -f services/live/Dockerfile -t caltrip-live .` from the repo root (distroless, non-root, port 8080).

| variable | default | |
| --- | --- | --- |
| `TRANSIT_511_API_KEYS` | — | one or more **authorized** keys, comma/space/newline separated; polled in round-robin, each within its own 60/hr. Absent (and no single key) → replay mode |
| `TRANSIT_511_API_KEY` | — | a single key; used only when `TRANSIT_511_API_KEYS` is unset |
| `PER_KEY_PER_HOUR` | `60` | each key's hourly request limit (511's per-key limit); a hard backstop — a key at its limit is skipped. Must be at least 1: the service refuses to start on 0 or less, which would turn off the limiter and the default quota with it |
| `KEY_RETIRE_AFTER` | `10` | 511 refusals in a row (401 or 403) on one key before it leaves the rotation until restart; `0` never retires a key. A 429 rests the key for ten minutes instead |
| `SENTRY_DSN` | — | Sentry project `caltrip-live`. When set: panics and errors as issues, traces of the `/now` requests (never `/sse/*` or `/healthz`), Warn and Error log lines as Sentry logs, and one event when a key is retired (its place in the list, never its value). Without it alerts are log lines only |
| `SENTRY_ENVIRONMENT` | `development` | `production` in `fly.toml`; production samples one trace in ten, elsewhere every trace |
| `SENTRY_TRACES_SAMPLE_RATE` | by environment | overrides the trace sample rate (0 to 1) |
| `SENTRY_RELEASE` | the build's commit, else `dev` | the deploy workflow passes the commit |
| `TOMTOM_API_KEY` | — | the traffic layer's TomTom key (a Fly secret). Absent: `/traffic` answers 503, or in a replay serves the illustrative sample. Never logged, sent to Sentry or put in `/healthz` |
| `TRAFFIC_EVERY` | `3m` | how often the 25 flow tiles are fetched, only while someone has asked for `/traffic` in the last 15 minutes |
| `TRAFFIC_TILES_PER_DAY` | `13000` | the daily tile cap (UTC day). On start the day's spend so far is assumed, not zero, so restarts can't exceed it. Keep 25 × (24 h ÷ `TRAFFIC_EVERY`) under it, or traffic stops for part of each day (the service warns at start) |
| `TRAFFIC_SAMPLE` | `testdata/traffic/illustrative.json` | the hand-drawn sample a replay serves without a key |
| `TRAFFIC_BASE_URL` | `https://api.tomtom.com` | tests only |
| `R2_ACCOUNT_ID` | — | history (below): the Cloudflare account of the R2 bucket. A Fly secret, set by the owner; never logged |
| `R2_HISTORY_BUCKET` | — | the private bucket the days are kept in (`caltrip-history`) |
| `R2_HISTORY_ACCESS_KEY_ID` | — | an R2 API token scoped to that bucket (object read and write): its access key id |
| `R2_HISTORY_SECRET_ACCESS_KEY` | — | …and its secret. Without all four (or in a replay) history is kept in memory only and `/healthz` says so; with some, the missing ones are named in a warning (never a value) |
| `VAPID_PUBLIC_KEY` | — | reminders (below): the push key pair's public half, base64url of the 65-byte P-256 point. A Fly secret, set once by `scripts/set-push-secrets.sh` |
| `VAPID_PRIVATE_KEY` | — | …and its private half, base64url of the 32-byte scalar. Never logged, sent to Sentry or put in `/healthz`. Without a matching pair push is off; a replay ignores both and makes its own pair for the run |
| `VAPID_SUBJECT` | `https://caltrip.pages.dev` | who a push service may contact about our messages; not a secret, set in `fly.toml` |
| `PUSH_HOSTS` | — | push services allowed besides the browsers' own, comma-separated (`push.example.net`, `*.example.net`, `127.0.0.1:9000`) |
| `LIVE_REPLAY` | — | `1` replays even with a key (saves quota in dev) |
| `POLL_TRIP_UPDATES` | `45s` (replay `15s`) | each feed is polled on its own interval; one 511 request per poll |
| `POLL_VEHICLE_POSITIONS` | `60s` (replay `15s`) | |
| `POLL_SERVICE_ALERTS` | `5m` (replay `15s`) | |
| `POLL_REGIONAL_VEHICLEPOSITIONS` | `60s` (replay `15s`) | 511's regional positions (`agency=RG`) |
| `POLL_REGIONAL_TRIPUPDATES` | `150s` (replay `15s`) | 511's regional trip updates |
| `POLL_BART` | `30s` (replay `15s`) | BART's own trip updates; cost 511 nothing |
| `POLL_INTERVAL` | — | sets all six at once; the per-feed variables still win |
| `BART_FEED_URL` | `https://api.bart.gov/gtfsrt/tripupdate.aspx` | BART's keyless feed; set it empty to switch BART off |
| `QUOTA_PER_HOUR` | — | caps the total further; the budget is otherwise 0.9 × usable keys × `PER_KEY_PER_HOUR` (below), and this can only lower it |
| `NETWORK_PATH` | `network.json` beside the schedule | the systems the map draws (`packages/data/generated/network.json`). Missing: the service runs without the network and connections views, and polls only Caltrain's feeds |
| `TIMETABLES_PATH` | `network-timetables.json` beside the schedule | ferry and regional-rail timetables for connections; missing is an empty set |
| `SYSTEM_POSITIONS` | `vta=reported,muni=reported,bart=estimated,rail=reported,ferry=reported` | what each system's feed gives for placing trains (from the measurement, `docs/live-service.md` › Measured); entries override one system each |
| `REFRESH_INTERVAL` | `15s` | re-merge between polls so statuses and `stale` follow the clock |
| `SCHEDULE_PATH` | `packages/data/generated/caltrain.json` (from the repo root or `services/live`) | |
| `REPLAY_DIR` | `testdata/bay` (every feed), else `testdata/evening` (Thursday commute), else `testdata/recorded` | the container replays `testdata/bay` from `/data/recorded` |
| `LIVE_ADDR` / `PORT` | `:8080` | |
| `ALLOWED_ORIGINS` | `*` | comma-separated, for CORS and for who may set reminders |
| `SSE_RING` | `128` | events kept per topic for resume |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | — | enables OTLP/HTTP traces and metrics; standard `OTEL_*` variables apply |
| `LOG_FORMAT` | text | `json` in the container |

**Quota and keys.** 511 sends `RateLimit-Limit: 60` per key per hour. The owner has additional **authorized** keys — 511 was told by email that the service uses them and agreed, and will flag if limits are breached — so the service polls through several keys at once (`TRANSIT_511_API_KEYS`) in plain **round-robin**: an incrementing index mod N, picking the next key that still has budget this hour. Each feed's polls therefore spread evenly across the keys, so each key's rate is total/N, and a per-key limiter (`PER_KEY_PER_HOUR`, default 60) is the hard backstop that never lets one key exceed its own limit (a key at its limit is skipped, and a feed with no key available keeps its last good copy, as under a 429).

**Duplicate and failing keys.** A key listed more than once in `TRANSIT_511_API_KEYS` is used once (two entries would give it two hourly budgets); the start-up log says how many repeats were dropped, never which. When 511 refuses one key `KEY_RETIRE_AFTER` times in a row with 401 or 403, that key is retired: it is skipped until the process restarts, an error is logged with its index, a Sentry event is raised if `SENTRY_DSN` is set, and `/healthz` shows it as `"retired": true` in `keyBudget`. A 200 clears the count; network errors and 5xx never count, since they say nothing about the key. A **429** ("over the limit for now") never counts toward retirement: the key rests for ten minutes (`restingUntil` in `keyBudget`) and comes back on its own (#154). The limiter's history is in memory, so after a restart 511 may still count the last hour; resting is how the pool waits that out without retrying. With every key retired nothing is sent, and `/healthz` answers **503** `"status": "down"`.

This is authorized multi-key use kept within each key's own limit, not rate-limit evasion: every request is identical across keys (same URL shape, same `Accept` header, **no per-key `User-Agent`** or other header change), so 511 can plainly correlate the keys; there is no randomization, jitter or bursting, and nothing works round a refusal. The way to poll faster is more authorized keys, or a higher per-key limit from 511 — never disguised traffic.

**The budget.** Each feed is polled on its own interval, by how fast it changes and how much riders lean on it (`server.DefaultIntervals`, pinned by `TestDefaultCost`):

| feed | interval | 511 requests an hour |
| --- | --- | --- |
| Caltrain trip updates (`agency=CT`) | 45 s | 80 |
| Caltrain vehicle positions | 60 s | 60 |
| Caltrain service alerts | 5 min | 12 |
| Regional vehicle positions (`agency=RG`, every operator) | 60 s | 60 |
| Regional trip updates | 150 s | 24 |
| BART's own trip updates | 30 s | 0 (no key) |
| **All** | | **236** |

The budget is **0.9 of what the usable keys allow** (`server.Quota`: ⌊0.9 × usable × 60⌋), never all of it, so the first poll and the tickers' phase never meet a key's limit (#153). Usable means neither retired nor resting. `FitQuota` fits the intervals inside it in this order: if everything fits, nothing changes; otherwise Caltrain's three keep their pace and the two regional feeds are stretched by one factor to fit what is left; if that would put either past 10 minutes, both are switched off and their systems' rows say "No live data right now"; if Caltrain's three alone don't fit, they are stretched by one factor. BART's feed is never changed. The intervals are re-fitted whenever the number of usable keys changes: a key retires, rests after a 429 or comes back (#154).

| usable keys | budget | Caltrain (TU / VP / alerts) | regional (VP / TU) | requests an hour | per key |
| --- | --- | --- | --- | --- | --- |
| 5 | 270 | 45 s / 60 s / 5 min | 60 s / 150 s | 236 | 47.2 |
| 4 | 216 | 45 s / 60 s / 5 min | 79 s / 197 s | 215.8 | 54.0 |
| 3 | 162 | 45 s / 60 s / 5 min | off | 152 | 50.7 |
| 2 | 108 | 64 s / 85 s / 423 s | off | 107.1 | 53.6 |
| 1 | 54 | 127 s / 169 s / 845 s | off | 53.9 | 53.9 |

`QUOTA_PER_HOUR`, when set, can only lower the budget. Exactly one instance runs. `/healthz` shows each feed's interval (`off` when switched off), the hourly cost, the number of keys, and each key's used/remaining this hour (by index — never the key value).

**Staleness is judged per feed.** A feed's copy is expected to be up to one interval old just before its next poll, so it is stale only once that poll is 90 s overdue (`merge.StaleAfter` past the interval), or its last poll was rejected, or it hasn't arrived. Trip updates polled every 45 s are therefore current up to 135 s old and never flagged between polls; a regional feed slowed to 197 s is current up to 287 s.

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
| `GET /sse/network` | `text/event-stream` of every system's trains on their lines, for the map (below) |
| `GET /now/network` | same as JSON |
| `GET /sse/connections/{id}` | `text/event-stream` of the next departures of each system the Caltrain station `{id}` connects to |
| `GET /now/connections/{id}` | same as JSON |
| `GET /traffic` | GeoJSON of the motorways and major roads slower than usual (below); `ETag`, `Cache-Control: public, max-age=60`, gzip when accepted, 304 on a matching `If-None-Match`. 503 `{"error":"traffic unavailable"}` when there's no key, the cap is reached or the last complete copy is over 15 minutes old |
| `GET /history/trains` | each Caltrain train's last 7 and 30 days (below): `{"asOf","source","since","onTimeUnderMinutes":6,"trains":{"522":{"d7":{"days","onTime","cancelled","medianLate"},"d30":{…}}}}`. From memory, never waiting on the store; `ETag` (changes only with a figure), `Cache-Control: public, max-age=3600`, gzip when accepted, 304 on a matching `If-None-Match` |
| `GET /push/key` | `{"key"}`: the key a browser subscribes with; `Cache-Control: public, max-age=300`. 503 `push-off` |
| `POST /reminders` | sets a reminder, or changes its lead ([Reminders](#reminders)) |
| `DELETE /reminders/{id}` | removes one: 204, also when there is none |
| `GET /healthz` | per-feed interval (`off`), `asOf`, age, `stale`, last error, poll and rejection counts; the key count and each key's used/remaining this hour, failures and `restingUntil` (by index, never the value); `network` (the network file loaded); `traffic` (`enabled`, `asOf`, `tilesToday`, `cap`, `capped`, `lastError`, never the key or a URL); `history` (`kept`, and `note` saying why not; `days` and `since` in memory, `unread` days of the last 30 not read from the store yet, `pending` days not written, `lastWrite`, `writes`, `failures`, `lastError`: never the account, a key, a URL or a signature); `push` (`on`, and `why` not; `kept`, and `note` saying why not; `unread` until the store has been read; `pending` reminders on how many `endpoints`; `sent`, `dropped`, `failures` and `lastError`, `storeFailures` and `storeLastError`: never an endpoint or a key); `status: ok | degraded | down`. 200 while the process runs, **503** once every key is retired (never in a replay) |

Without the network file, the network and connections routes answer 404 `"network data not loaded"`. Unknown station or train → 404 on `/now`, and on `/sse` a 200 stream with one `not-found` event (EventSource can't read a failed response's status, so this is how the client learns to stop retrying). `/now` before the first poll → 503.

### Events

Every event except `heartbeat` and `not-found` has an `id:`. Ids are `<process epoch>-<sequence>`, per topic. `EventSource` reconnects with `Last-Event-ID`; clients that can't set it may pass `?lastEventId=`. If the id is still in the topic's ring the stream replays exactly the events missed. Otherwise (too old, another process, garbage) it starts with a `snapshot`. To go from first paint to live without a gap, open the stream with the `X-Last-Event-ID` from `/now`.

| event | data | client does |
| --- | --- | --- |
| `snapshot` | the full view (below) | replace what it holds. Also sent mid-stream when a train's run changes day, or when a replay loops |
| `patch` | header + `departures` / `alerts` / `stops` / `vehicles` (the alerts topic: `alerts` only) as `{upsert: [...], remove: [keys]}`; trip `status` and `position` when they changed (`position: null` = no longer reported); station and trip: `alertsAsOf` and `alertsStale` always. Network: `everySeconds`, `vehicles` as changes, `systems` whole when any row changed. Connections: `systems` whole | upsert by key (departures and Caltrain vehicles: `train`, network vehicles: `id`, alerts: `id`, stops: `stationId`), remove keys, take the header, re-sort departures by `scheduledAt` then train, vehicles by train (network: by id) |
| `freshness` | header only; station and trip streams add `alertsAsOf` and `alertsStale` | update `asOf` / `stale` (and `alertsAsOf` / `alertsStale`) |
| `heartbeat` | `{"now": "…Z"}`, the service's clock (a replay's virtual one); no `id` | note the stream is alive; line countdowns up with `now` |
| `not-found` | `{"status": 404, "error": "unknown station atlantis"}`; no `id`, then the stream ends | stop; don't retry |

A `heartbeat` goes out as soon as the backlog is sent and every 15 s after (`sse.Heartbeat`), on every stream. It keeps idle streams open through proxies (Fly.io's closes connections idle for 60 s), and unlike a comment line EventSource surfaces it, so the browser client (`@caltrip/data/live/browser`) marks its view stale and reopens the stream when nothing at all has arrived for 45 s.

### Payloads

Every payload carries the header `{ asOf, stale, source }`:

- `asOf` is the publish time of the feed the view's values come from: trip updates for station and trip views, vehicle positions for the vehicles view, service alerts for the alerts view. `null` before that feed has arrived.
- `stale` is that feed's staleness (above): more than 90 s past its next poll, its last poll rejected, or not arrived yet. So the alerts view, polled every 5 min, is current until 6.5 min after its last poll; alerts never hold a board back. `/healthz` reports every feed.
- `source` is `"511"` or `"replay"`.

Station and trip views also say how fresh their `alerts` are, because those come from the last good service-alerts copy, which can be hours older than the trip updates the header follows (#158): `alertsAsOf` (that copy's publish time, `null` before it has arrived) and `alertsStale` (that feed's staleness, as in the alerts view's header).

Station view:

```jsonc
{ "asOf": "2026-10-24T05:46:24Z", "stale": false, "source": "511", "station": "san-francisco",
  "departures": [{ "train": "172", "service": "local", "direction": "sb", "destination": "tamien",
                   "departs": "22:55", "scheduledAt": "2026-10-23T22:55:00-07:00",
                   "expectedAt": "2026-10-23T22:55:00-07:00", "delayMinutes": 0,
                   "status": "scheduled", "provenance": "live" }],
  "alerts": [], "alertsAsOf": "2026-10-24T05:44:10Z", "alertsStale": false }
```

`departures` covers 45 minutes back to 4 hours ahead, without a terminus's arrivals. `status` is `scheduled | boarding | departed | cancelled`. `expectedAt` and `delayMinutes` are present only when 511 says something about the train. Departure fields follow `Departure` in `docs/data.md`, plus `direction`, `destination`, `scheduledAt` and `expectedAt`, and `arrivesAt` and `leavesAt`: 511's own arrival and departure events for the stop, exactly as sent (never the timetable's or a delay carried from another stop; no `arrivesAt` at a train's first stop). At a stop with no published dwell `expectedAt` is 511's arrival, which is what the delay is measured against; the Station view uses `arrivesAt` and `leavesAt` to tell arriving, at the platform and departing apart. There is no `track`: GTFS-RT doesn't carry it.

Trip view: `train, service, direction, serviceDate, runsToday, status (scheduled | running | finished | cancelled | not-running), stops[{stationId, departs, arrives?, scheduledAt, expectedAt?, delayMinutes?, status (upcoming | departed | skipped | cancelled), provenance}], position, alerts, alertsAsOf, alertsStale`. When the train doesn't run today it shows the next day it runs, within a week.

`position` is `VehiclePosition` from `docs/data.md`: `train, service, direction, lat, lon, bearing?, between: [stationId, stationId], fraction, asOf, provenance, estimated?` (`service` and `direction` added so the map can draw a train without the schedule).

Vehicles view: the header plus `vehicles`, one `VehiclePosition` per train 511 currently places, in train order. A train that stops reporting is removed. `between` is the segment 511 implies (the stop before the first stop it still predicts), else the segment nearest the reported point. `asOf` is the vehicle's own timestamp for its fix.

**When 511's position contradicts its stop updates** (#122): the reported point lies on a segment before a stop the trip updates say the train had left at the fix's time (expected time more than 2 min before it), or on or past a stop it hadn't reached (more than 2 min after), and more than 500 m from that stop. Then the point isn't served. The train is placed from 511's stop times instead, and says so:

```jsonc
{ "train": "162", "service": "local", "direction": "sb", "lat": 37.61518, "lon": -122.39923,
  "between": ["san-bruno", "millbrae"], "fraction": 0.5, "asOf": "2026-11-18T04:43:30Z",
  "provenance": "live", "estimated": "stop-times" }
```

- `between` is the last stop the train had reached and the next (skipped stops left out) at `asOf`, and `fraction` the share of the time between their expected times gone. Before its first stop it is **at** that stop, and after its last at the terminus: `between` names the station twice, `fraction` 0 (#156). `between: [a, a]` means "at a" wherever it appears.
- `asOf` is the trip-updates copy's time, not now, so the estimate moves only when trip updates arrive (every 45 s), as a fix moves only when vehicle positions do.
- Only stop times that are current can contradict a fix (#155): a trip-updates copy that is stale, rejected, or more than 90 s older than the fix never overrules it, and the fix is served.
- `lat`/`lon` are on the straight line between the two stations; there is no `bearing`.
- A stop 511 no longer lists counts at its timetable time moved by 511's delay at the first stop it still predicts.
- If 511's stop times can't place the train (fewer than two stops with a time), it has no position: absent from the vehicles view, `position: null` on its trip.
- The same contradicted point is not used to call a train `boarding`.

A position that agrees is served exactly as before, with no `estimated` key. Old clients that don't know the key read an estimate as one of 511's positions: placed where 511's stop times put it, not where the contradicted point was.

Network view (`/now/network`): every train of every system the map draws, placed on its line. The header follows 511's regional positions feed.

```jsonc
{ "asOf": "2026-11-27T17:00:00Z", "stale": false, "source": "511", "everySeconds": 60,
  "systems": [{ "system": "caltrain", "feed": "511", "positions": "reported", "asOf": "…", "stale": false, "vehicles": 14 },
              { "system": "bart", "feed": "bart", "positions": "estimated", "asOf": "…", "stale": false, "vehicles": 41, "unplaced": 0 },
              { "system": "ferry", "feed": "511", "positions": "none", "asOf": null, "stale": false, "vehicles": 0, "note": "No live data right now" }],
  "vehicles": [{ "id": "150", "system": "caltrain", "line": "caltrain", "alongM": 21683, "asOf": "…", "source": "reported",
                 "prev": { "station": "millbrae", "alongM": 20015, "at": "…" }, "next": { "station": "burlingame", "alongM": 23351, "at": "…" },
                 "label": "Local 150", "destination": "Tamien", "provenance": "live" },
               { "id": "bart:1965474", "system": "bart", "line": "bart:red", "alongM": 3113.6, "reverse": true, "asOf": "…",
                 "source": "estimated", "next": { "station": "bart:906201", "alongM": 4448, "at": "…" }, "provenance": "live" }] }
```

- `everySeconds`: how often Caltrain's positions are fetched now (it follows the usable keys; 169 s with one key); the web app's positions sentence says it in words (#161). Each row has its own `everySeconds` for its feed, absent when the budget has switched that feed off.
- `systems`: every system in the network file, in its order. `positions` is what its feed gives (`SYSTEM_POSITIONS`): `reported` (the operator's positions, projected onto the line), `estimated` (placed from the operator's expected stop times), `none`. A stale or silent feed keeps its row, has no vehicles and says "No live data right now". `unplaced` counts trains left out: a stop the file doesn't know, or a position more than 400 m from its line. A bus or a route the map doesn't draw is not counted. `nextAt`, for a system with a timetable here (ferries and regional rail) that has no vehicles in the view, is its earliest timetabled departure from any of its stations after the view's clock; absent otherwise, and for BART, VTA and Muni always.
- `vehicles`, by `id` (Caltrain: the train number; others `<system>:<trip id>`): `line` and `alongM` (metres from the line's start in `network.json`), `reverse` (travelling toward the start), `asOf` (when `alongM` was true: the fix, or the feed's time for an estimate; the client moves it on toward `next`), `source` (`reported | estimated | timetable`), `standing` (the station it is stopped at), `prev` (the stop it left and when; absent until a trip has been seen to leave one, so a trip first seen mid-run draws no tail), `next` (the stop it is expected at and when), `label`, `destination`, `provenance`.
- Caltrain's come from its merged state (the vehicles view, unchanged). VTA's and Muni's come from 511's regional positions, the pass of a doubled-back line nearest the train's last place winning. BART's come from BART's own feed: between the stop a trip has left (remembered from when it dropped off the feed's list) and the next, by the share of the time between them gone; a stop the feed still lists as passed counts as the one left; a trip with no stop left behind approaches its next stop at the pace of the segment after, and only when that puts it inside the segment before its next stop. BART lists trips up to 90 minutes before they run, often only their first stop: a trip that would sit further back than the stop before, or whose direction can't be told, isn't placed (and isn't counted in `unplaced`: it has done nothing wrong). BART's feed names no route, so a trip's line is the one whose stops hold its stations, in order. Its platforms (`W40-3`) are in the network file's `stopIds` beside the regional ids, put there by the network build from BART's own GTFS (#189), so a lookup finds them as written.
- BART, VTA and Muni have no timetable here: when their feed is silent their trains are absent, never guessed.

Connections view (`/now/connections/{id}`): for each system the Caltrain station connects to (`network.json` › interchanges, in the file's order; `[]` for none, and for a schedule station the file doesn't list, Stanford), that system's station and its next four departures, soonest first. A train ending at the station is no departure.

```jsonc
{ "asOf": "…", "stale": false, "source": "511", "station": "millbrae",
  "systems": [{ "system": "bart", "station": "bart:millbrae-bart", "name": "Millbrae BART", "feed": "bart", "stale": false, "asOf": "…",
                "departures": [{ "line": "bart:red", "lineName": "Red", "color": "#ff0000", "destination": "Richmond BART/Amtrak",
                                 "at": "…", "source": "estimated", "provenance": "live" }] }] }
```

`source` is `live` (511's predictions), `estimated` (BART's own stop times) or `timetable`. Ferries and regional rail fill from their timetables (`network-timetables.json`) where the feed is silent; BART, VTA and Muni show no rows then and `stale: true`, with no `note`: the page has the words ("No live times right now", and how long the feed has sent nothing, `apps/web/src/baymap/ConnectionsLive.tsx`); `note` carries only a reason of the service's own (#240). The header is the stalest connecting system's.

Alerts view: the header plus `alerts`, every current and planned alert on the line by id, whatever it names (station views and trip views carry only the alerts that touch them). An empty feed is `"alerts": []`; 511 often has none. It is built from the service-alerts copy the poller already holds: the topic costs no 511 requests.

Alerts: `id, severity (minor | major | planned | info — the AlertCard vocabulary), title, body, effect?, href?, affects {stationIds, trainNumbers, routeIds, agencyWide?}, startsAt, endsAt?, provenance`.

- `elevators` is `[{id, stationId, name}]` when the alert names an elevator as its stop (511's accessibility alerts: `SMT-01-NB`, "San Mateo Northbound"); the station is in `stationIds` too.
- An alert that hasn't started yet is `planned`.
- Ended alerts are dropped.
- Alerts are targeted, so a client intersects `affects` with its saved trips. A station stream carries alerts that touch the station, any train in its departures, those trains' routes, or the whole agency. A trip stream carries alerts that touch the train, its route, any of its stations, or the whole agency.

### Traffic

The map's traffic layer comes from TomTom's vector flow tiles (Traffic API, `relative` style), fetched here so that the key stays on the server and no rider's browser talks to TomTom. `internal/traffic`:

- **Which tiles:** the 25 z10 tiles over the Bay's freeways (lon −122.75 to −121.5, lat 37.0 to 38.2), `roadTypes=[0,1,2]` (motorways, international and major roads), `margin=0`.
- **When:** every `TRAFFIC_EVERY` (3 min), only while someone has asked for `/traffic` in the last 15 minutes; a request after a quiet spell starts a refresh at once and waits for it (up to 8 s) rather than answer 503. Four tiles at a time inside 20 s. **Every tile must succeed** for the file to be replaced; otherwise the last complete copy is served with its true age until it is 15 minutes old.
- **Budget:** at most `TRAFFIC_TILES_PER_DAY` (13,000) tiles a UTC day; every request counts. On start the spend is assumed: the elapsed share of the day × 25 tiles × refreshes a day. A 403 or 429 stops the refresh at once and nothing is fetched for 15 minutes.
- **The file:** only stretches under 75% of free-flow speed, in four steps (1: under 75%, 2: under 50%, 3: under 25%, 4: closed), one `MultiLineString` per step, clipped to each tile (so a road across a tile edge is drawn once), simplified to 15 m and rounded to 5 decimals, at most 150 KB gzipped (the tolerance doubles until it fits). `{"type":"FeatureCollection","asOf":…,"source":"tomtom","attribution":…,"features":[…]}`. The attribution is TomTom's own copyright caption (`/map/2/copyrights/caption.json`, asked for at most once a day, as TomTom's terms ask in 17.3), or "© TomTom" until that is had.
- **Errors:** every error is stripped of its URL and query before it reaches a log line, Sentry or `/healthz`.
- **Replay:** without a key, `testdata/traffic/illustrative.json` (`"source":"replay"`, `"attribution":"Illustrative"`), traced by hand from OpenStreetMap. TomTom's data is never committed.

### History

How each Caltrain train has run, for the map's train card (WP24, #205). `internal/history`:

- **What:** per train and service day (Pacific; a run after midnight is its start day's), from the trip views each merge makes: the lateness at its last stop from 511's last prediction for it made **before the time it predicted** (`lateSec`, `predictedAt`, `arrivesAt`), the worst lateness at a stop reached, each stop's taken the same way (`worstSec`), and `cancelled` (511's `CANCELED`, or its last stop `SKIPPED`: terminated mid-run). Only trains 511 named that day; the same copy (`asOf`) is folded once, and an older copy than one already folded (a replay looping, a restart) is ignored.
- **Counted:** a run is done once cancelled or past its predicted arrival. Per span (the last 7 and 30 service days, today included): `days` done, `onTime` (under 6 minutes late at the last stop, Caltrain's definition, `docs/facts.md`), `cancelled`, `medianLate` in whole minutes over the days it ran (mean of the middle two for an even count, half away from zero; null when none).
- **Kept:** in R2, `days/YYYY-MM-DD.json`, with the four `R2_*` variables above: the last 30 read on start (each retried at every tick until read), the days that changed written every 5 minutes and once more on shutdown (which waits up to 4 s for it, inside the 5 s Fly allows by default), never a day not yet read. GetObject and PutObject only, signed with SigV4 by hand (`r2.go`; `TestSignMatchesAWSExample` pins AWS's worked example), 20 s per call, off the poll path: a slow or hanging bucket holds only the writer (`TestHistoryHangingStoreDelaysNothing`). Errors carry the operation, the object and the HTTP status only (`TestHistoryFailureLeaksNoSecret`). A replay is never written.

### Reminders

A reminder rings before a train leaves, as a Web Push message, so it rings with the site closed. `internal/reminders`, sent by `internal/webpush` (RFC 8291 encryption and the RFC 8292 ES256 token, standard library only; `TestEncryptMatchesRFC8291AppendixA` pins the RFC's example). No account: the browser's push subscription is the identity. No 511 request is made for it.

`POST /reminders` takes:

```jsonc
{ "subscription": { "endpoint": "https://…", "keys": { "p256dh": "…", "auth": "…" } },
  "kind": "depart", "operator": "caltrain", "trip": "526", "stop": "san-francisco",
  "scheduledAt": "2026-12-28T18:20:00-08:00", "leadMinutes": 10 }
```

and answers 201, or 200 when the same reminder is there already (its lead is changed), with `{"id", "fireAt", "basis": "live" | "timetable", "expiresAt"}`, and `"illustrative": true` when the service is replaying a recording (absent otherwise). `id` is made from the endpoint, kind, operator, trip, stop and time, so only who set it knows it, and knowing it is what allows the `DELETE`. Failures are `{"error": "<code>"}`:

| status | code | |
| --- | --- | --- |
| 400 | `bad-request` | not the body above: a bad time, another `kind`, a `p256dh` that isn't an uncompressed P-256 point (65 bytes) or an `auth` that isn't 16 bytes, an endpoint over 1,024 characters, with a character URLs don't use, or with a query (only `?token=…` on `*.notify.windows.com` may have one) |
| 403 | `origin` | no `Origin`, or not one in `ALLOWED_ORIGINS`. `DELETE` too |
| 409 | `too-many` | 4 are pending for this subscription |
| 413, 415 | `too-large`, `content-type` | over 4 KB, or not `application/json` |
| 422 | `operator`, `unknown-trip`, `mismatch` | not an operator here (only `caltrain`), no such train, or the timetable doesn't have it leaving that stop at `scheduledAt` |
| 422 | `lead`, `past`, `too-far` | not 1 to 120 minutes; it would have rung already; more than 7 days ahead |
| 422 | `cancelled` | the live copy says the train is cancelled or skips the stop: nothing is stored (one set before stays, and gets its notice) |
| 422 | `endpoint-host` | not https on a browser's push service (Google, Mozilla, Apple, Microsoft, `PUSH_HOSTS`): the service posts nowhere else and follows no redirect |
| 429 | `too-many-requests` | over 10 writes a minute from one address (`DELETE` too), 60 reminders pending from it, or 200 set in 24 hours (riders on a train's Wi-Fi or one mobile gateway share an address); with `Retry-After`. The address is `Fly-Client-IP`; an IPv6 /64 counts as one |
| 503 | `push-off`, `full` | no key pair; 5,000 pending, or 3 MB of them as stored |

- **When:** every 15 s, on the poller's clock. The departure is 511's expected time when the trip-updates copy is current and gives one for that train at that stop, else the timetable's; it rings `leadMinutes` before. A cancelled train is told once, from 60 minutes ahead (or the lead, if longer), and so is a train that runs but skips the stop. Nothing is sent more than 2 minutes after the departure, or for a train 511 says has been and gone. A train so late that its reminder would come after it expires rings a minute before that instead: early, with the right time.
- **What it says:** all of it is written here, and the worker shows it as it is: `{"v":1,"id","title","body","tag":"caltrip-r-<id>","url":"/"}`. The body always says where the time is from: "Live from 511 at 6:13 PM.", "Timetable time: no live times right now.", or, in a replay, "Replayed 511 recording (illustrative)."
- **Answers:** 2xx deletes the reminder. 404 and 410 mean the subscription has ended: all its reminders are deleted. 429, 5xx and no answer are tried again at the next tick. 401 and 403 are too, with one error logged a tick: a bad key must not empty the store. Any other 4xx, three times for one reminder, drops it.
- **What is stored, and for how long:** the endpoint, its two keys, operator, trip, stop, time, lead and when it was set. A reminder is deleted when it is sent, when it is removed, or 15 minutes after the timetable's departure: at most 7 days and 15 minutes. Nothing is kept after sending. No account and no IP address: writes are counted against a hash of the address, salted with a random value made at start, in memory only (a minute for the writes, a day for the reminders set, and beside a pending reminder until it goes). It is never stored or logged, and a restart forgets it and starts the counts again. Logs have counts and the first 8 hex digits of an endpoint's hash; reminder requests are never traced.
- **Where:** one object, `push/reminders.json` (`{"v":1,"reminders":[…]}`), in history's bucket with the same four `R2_*` secrets. Read on start and never written before that. An object that can never be read (corrupt, another version, over 4 MB) is logged as one error, the list starts empty, and the next change replaces it; a read that merely fails is tried again. It is written about 2 s after a change and once on shutdown, after the open requests (which get 2 s to finish) and inside the same 4 s. A crash within those 2 s can lose a new reminder or send one twice (the second replaces the first on the device). Without the secrets, or in a replay, reminders are in memory only and `/healthz` says so.
- **The key pair is permanent.** Browsers subscribe to the public key, so a new pair ends every subscription and the reminders pending on them. The owner sets it once:

  ```sh
  services/live/scripts/set-push-secrets.sh
  ```

  It pipes `cmd/vapidgen` (which writes only into a pipe, never to a terminal or a file) into `fly secrets import`, prints no value, stops if a pair is already set, and restarts the machine.
- **Locally** `pnpm live:dev` makes a pair for the run and really sends, to a subscription made on localhost. Its clock is the recording's (`now` in `/healthz`), so `scheduledAt` must be a departure near that time: today's answers `too-far` or `past`. The pair changes at every start, and with it the subscription.

### Data honesty

- `provenance: "schedule"`: from the published GTFS, no realtime said otherwise.
- `"live"`: from 511, joined to the schedule.
- `"illustrative"`: from a replayed recording. The data is real, but it isn't about now.
- A position with `estimated: "stop-times"` is placed from 511's expected stop times, not a GPS fix (above). Its `provenance` says where the times came from (`"live"`, or `"illustrative"` in a replay).
- Every network vehicle and connection departure says where it came from (`source`) as well as its `provenance`. Nothing is shown for a system whose feed is silent and that has no timetable here.
- Delays compare like with like. Caltrain's timetable publishes arrival = departure at most stops, while 511 predicts a departure one minute after the arrival. So without a published dwell, the delay is the predicted arrival against the timetable. Otherwise every on-time train would show +1.
- Stops 511 doesn't mention take the delay of the last stop it did. Stops before the first one it predicts have been passed.

## Validation

A feed is rejected, and the last good copy kept and marked stale, when any of these hold:

- it doesn't parse as GTFS-RT
- its header timestamp is missing, more than 5 min ahead, more than an hour old, or older than the last good copy
- it is `DIFFERENTIAL`
- most of its trip-bearing entities name trips the loaded schedule doesn't have (the schedule and the feed are out of step)
- it is larger than its kind's limit (`Kind.MaxBody`: 4 MB for Caltrain's feeds and BART's, 6 MB for the regional ones, over 10 times the largest measured): refused unread when it says its length, else as soon as it passes the limit. Decoding costs about 12.5 times the body, so a decode stays near 75 MB at most on the 256 MB Machine

A handful of unknown trips are dropped and logged; the rest of the feed is used.

The regional and BART feeds have no schedule here: they are checked for the header rules above and for entities of the right sort, with positions inside the map's area (lon −123.1 to −121.2, lat 36.9 to 38.3). As a regional copy is accepted, every entity not on a drawn line (buses, mostly) is dropped at once (`feed.Keep`), so the held copy is small. A rejected regional or BART copy affects only its own systems' rows: Caltrain's views are built as before.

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
internal/netdata/    load network.json and the timetables; lookups by any feed's ids (BART's own among them)
internal/place/      placing along a line: from a position, between two stops, approaching the next; per-trip memory
internal/netview/    the network and connections views and their diffs
internal/traffic/    TomTom flow tiles: which, fetching (key never in an error), reducing to slow roads; the refresh, cap and file
internal/history/    how each Caltrain train has run: the record from each merge, the R2 store (SigV4 by hand) and its fake, /history/trains
internal/webpush/    Web Push: message encryption, the VAPID token and pair, one send
internal/reminders/  reminders: the operators, the store, when each rings and what it says
cmd/vapidgen/        make the VAPID pair, into a pipe only
cmd/feedstat/        measure a recording of every feed, trim it to the systems drawn; say what a recording of SacRT's feeds holds
scripts/record.sh    record polls into testdata/recorded (OUT= for another directory; FEEDS=all for every feed)
scripts/record-sacrt.sh  record SacRT's three feeds and its GTFS zip (no key); the record-sacrt workflow runs it for an hour
scripts/set-push-secrets.sh     set the VAPID pair as Fly secrets, once
scripts/set-history-secrets.sh  set the history bucket's Fly secrets
testdata/            recorded feeds (see testdata/README.md)
```
