# @caltrip/data

The data layer the screens read: types, the Caltrain schedule from 511's GTFS, the 511 real-time client, and the 2026-10-22 fixture scenario. No React.

| import | what | where it runs |
| --- | --- | --- |
| `@caltrip/data` | types, `createSchedule`, `mergeDepartures`, time helpers (`formatTime`, `toWallClock`, …) | anywhere, islands included |
| `@caltrip/data/caltrain` | `caltrain`: the schedule from `generated/caltrain.json`, ready to query | build time and servers (pulls ~350 KB of JSON; give islands props) |
| `@caltrip/data/fixtures` | the scenario as plain literals: boards, saved trip, real-time snapshot, vehicles, alerts, connections, facts | anywhere |
| `@caltrip/data/live` | 511 GTFS-Realtime + SIRI client, `toSnapshot`, replay mode | servers only (protobuf, needs `TRANSIT_511_API_KEY`) |
| `@caltrip/data/live/browser` | `subscribe` to a `services/live` stream, `fetchNow`, the payload types, the fixture fallback | browsers and islands (~4 KB gzip, no Node, no schedule) |

```ts
import { caltrain } from "@caltrip/data/caltrain";
import { scenario } from "@caltrip/data/fixtures";

caltrain.departures("san-francisco", "palo-alto", scenario.now, { realtime: scenario.realtime });
// → 526 Express 18:20 → 18:59 Trk 6, 154 Local +4, 428 Limited …, each with its provenance
caltrain.stopsBetween(526, "san-francisco", "palo-alto"); // 22nd Street 18:24 … Palo Alto 18:59
caltrain.fare("san-francisco", "palo-alto");              // $8.50, 3 zones, from the GTFS fare tables
caltrain.positionsAt(scenario.now);                       // where the timetable puts every running train
```

## Conventions

- **Station ids** are slugs of the station name: `san-francisco`, `22nd-street`, `san-jose-diridon`, `millbrae`. Each station keeps its GTFS parent id and its platform stop_ids by direction (what GTFS-Realtime refers to).
- **Times** are `"HH:MM"` on the service day, 24-hour, as GTFS writes them: a train after midnight is `"24:05"`, so a day sorts correctly. Use `formatTime` or `toWallClock` to display them.
- **`Departure.departs` / `arrives`** are always the published times. Lateness is `delayMinutes` (`0` = confirmed on time, absent = unknown). `provenance` says where the row's real-time layer (delay, track, status) came from, and is `schedule` when there isn't one.
- **`VehiclePosition.between`** is the train's previous and next stop, equal when it is at a station.
- **Train numbers** are numeric; holiday trips such as `M143` keep their full id in `tripId` (the GTFS-Realtime join key) and print as `143`.

## Provenance in the fixture

The fixture's train times, stops and fares are the published schedule, and `test/scenario.test.ts` checks every one against `generated/caltrain.json`. Tracks, delays, statuses, vehicle positions and connecting-agency times are labelled `illustrative`. So are the alerts and the planned fare change: neither the GTFS nor a live feed carries them yet.

## Regenerating the schedule

```sh
pnpm --filter @caltrip/data gtfs                      # fetch operator CT from 511 (one request of the 60/hour quota)
pnpm --filter @caltrip/data gtfs -- --zip feed.zip    # parse a GTFS zip already on disk
```

The key comes from `TRANSIT_511_API_KEY` in the environment or `apps/web/.env`. The output has one station, train, calendar or shape per line, so a new feed reads as a reviewable diff. Shapes are simplified to 4 m. Only Caltrain is parsed so far. Connecting operators in 511 are `SC` (VTA), `BA` (BART), `SM` (SamTrans), `CE` (ACE), `AM` (Capitol Corridor) and `CR` (Santa Cruz METRO, Highway 17 Express), and they are next.

## Real time

`createLiveClient({ schedule: caltrain, apiKey })` polls trip updates, vehicle positions and alerts (three requests) and returns a `RealtimeSnapshot` in station terms. Without a key it replays the fixture scenario. Delays come from 511's absolute stop times against the schedule. A vehicle stopped at one of its stations is marked boarding. Caltrain's SIRI StopMonitoring carries no platform names today, so `withStopVisits` adds tracks only when 511 starts sending them. `test/fixtures/511/` holds feeds recorded on October 23, 2026 for the tests (and for `services/live`).

## Live in the browser

`services/live` polls 511 and serves one resumable SSE stream per station, per train, and one for every vehicle (`services/live/README.md`). `@caltrip/data/live/browser` follows one:

```ts
import { subscribe } from "@caltrip/data/live/browser";

const live = subscribe("san-jose-diridon", { baseUrl: import.meta.env.PUBLIC_LIVE_URL }); // or 526, or "vehicles"
const state = useSyncExternalStore(live.listen, live.getSnapshot);                      // React 18 and 19
// state.view: StationView | TripView | VehiclesView; state.asOf, state.stale, state.source, state.status
live.close();
```

- **Topics.** A station id is a station stream, digits are a train (`526`, `"526"`; `"M143"` is 143), and `"vehicles"` is the map's stream.
- **Payloads.** The views are the service's payloads with train numbers as numbers, so departures, alerts and vehicles have this package's types plus `direction`, `scheduledAt`, `expectedAt` and `destination`.
- **Resume.** The browser's own reconnects send `Last-Event-ID`. When it gives up (404, network) the client reopens with `?lastEventId=`, backing off from 3 s to 60 s. A patch that arrives with nothing to apply it to restarts the stream from a snapshot. `fetchNow(topic)` gives a first paint and its id. Pass it as `initial` to go live without a gap.
- **Fallback.** If no snapshot arrives within 3 s, or there is no `EventSource` (SSR), `view` is the fixture scenario: `source: "fixture"`, `stale: true`, rows keeping their own provenance. It covers the San Francisco and San Jose Diridon boards and the vehicles; trips and other stations get `view: null`. With no `EventSource` a first-paint `initial` view stays, `status: "reconnecting"` and stale. Once the service has answered, a lost connection keeps its last view with `status: "reconnecting"` and `stale: true`, and never switches to the fixture.
- **`stale`** is the service's flag (a feed older than 90 s, rejected, or missing), or no connection, or the fixture.

The default `baseUrl` is `http://localhost:8787`, where `pnpm live:dev` runs the service.

## Tests

`pnpm --filter @caltrip/data check` runs `tsc` and vitest: the parser on a tiny synthetic feed, queries against the generated schedule (holidays, after-midnight trains, fares, positions), the fixture against the GTFS, the live client against the recorded feeds, and the browser client against a fake EventSource.
