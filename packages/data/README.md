# @caltrip/data

The data layer the screens read: types, the model and registry of every system, the Caltrain schedule from 511's GTFS, the 511 real-time client, and the 2026-10-22 fixture scenario. No React.

| import | what | where it runs |
| --- | --- | --- |
| `@caltrip/data` | types, `createSchedule`, `mergeDepartures`, time helpers (`formatTime`, `toWallClock`, …), place search (`matchPlaces`, `nearestStops`, `reachOf`, `groupByReach`) | anywhere, islands included |
| `@caltrip/data/core` | the registry: `BUILT_SYSTEMS`, `PLANNED_SYSTEMS`, `REGIONS`, `systemEntry`, `regionById` | anywhere |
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

## Layout

| folder | what |
| --- | --- |
| `src/core/` | the generic model, the registry of systems and regions, their sources, the single-agency GTFS reader and fares ([`docs/data.md`](../../docs/data.md) › Core) |
| `src/gtfs/` | Caltrain's schedule: `parse.ts` (the core's reader, then `caltrain-view.ts`), the queries, the per-origin files |
| `src/network/` | the Bay network's types, as views of the core's, and its lookups |
| `src/live/`, `src/places/`, `src/fixtures/` | live data, place search, the fixture scenario |
| `scripts/` | `gtfs.mjs`, `system.mjs`, `gtfs-summary.mjs`, and `args.mjs` and `fetch.mjs`, which the first two share |
| `generated/` | what the build scripts write; never edited by hand |

Only `core/registry.ts` and `core/fares.ts` may reach a page's scripts. `core/sources.ts`, `core/read.ts`, `core/read-fares.ts` and `core/summary.ts` are for build scripts only.

## Places

`src/places` answers "which stations are near Stanford / 94301 / SFO" without a geocoder. The places themselves are a static gazetteer, `apps/web/public/places/places.json` (a region under its own address has its own, `public/sac/places/places.json`; built by `tools/map/build-places.mjs` from OpenStreetMap and the Census ZCTA Gazetteer); islands fetch it, it is never imported here.

```ts
import { matchPlaces, nearestStops } from "@caltrip/data";

const [stanford] = matchPlaces("stanford university", places);   // folded case and accents; exact, prefix, word start, substring
nearestStops(stanford, stops, 3);
// → [{ stop: Palo Alto, metres: 1398, direction: "N" }, { stop: California Avenue, … }, { stop: Menlo Park, … }]
matchPlaces("94301", places);   // a five-digit query matches ZIP codes only
matchPlaces("sfo", places);     // `alt` names count: San Francisco International Airport
```

- `matchPlaces(query, places, limit = 5)`: best first, then by kind (cities and towns, airports, universities, neighbourhoods, … ZIP codes), shorter names, and the gazetteer's order, so ties are stable. Filler words the names don't carry ("Mission **District**", "San Mateo, **CA**") are dropped in a second pass that ranks half a tier lower.
- `nearestStops(point, stops, n = 3)`: haversine distance in metres and the eight-wind compass point from the place to the stop. Distances are straight-line, never walking or driving. A `Stop` carries its `agency` (`Agency`, a system's id; `agencyLabel` names it as the registry does), so any agency's stops can join the same list. Pass stops with service only (Stanford, event-only, has none in the feed).
- `matchPlaces(query, places, limit, far?)`: with a `far(place)` predicate, a place within reach of the line ranks above a far one among equal matches, whatever its kind ("mission district" lists Mission Bay before Mission Springs).
- `reachOf(point, own, others = [])`: what a card lists. The three nearest of `own` (the Bay's are Caltrain's stations; a region without a main railway gives all of its), then the nearest two of each agency in `others` (the BART and VTA stops from `stops.json`) when its nearest is closer than `own`'s or `own`'s is past `FAR_METRES` (5 miles); `far` says whether it is. One of theirs within `SAME_SITE_METRES` (400 m) of a listed station is that station: it shows as `also` on its `NearStop` and is not listed again.
- `groupByReach(places, reach)`: places that would list the same stations in the same order become one group, with each station's nearest and farthest distance over the group.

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
pnpm --filter @caltrip/data gtfs                            # fetch operator CT from 511 (one request of the 60/hour quota)
pnpm --filter @caltrip/data gtfs -- --zip /path/feed.zip    # parse a GTFS zip already on disk
```

`--zip` takes a space. `--zip=<path>`, or `--zip` with no path, is refused before anything is downloaded. A relative path is read from `packages/data`.

The key comes from `TRANSIT_511_API_KEY` in the environment or `apps/web/.env`. The output has one station, train, calendar or shape per line, so a new feed reads as a reviewable diff. Shapes are simplified to 4 m. `feed.version` is 511's feed version and `feed.fetchedAt` is when it was fetched.

**Weekly refresh.** You rarely need to run this by hand. `.github/workflows/gtfs-refresh.yml` regenerates `generated/caltrain.json` every Monday at 13:17 UTC, or when it is started from the Actions tab. It uses the `TRANSIT_511_API_KEY` repository secret, which is one request of the quota. If the schedule changed, it runs `pnpm build && pnpm check`. Then it opens or updates a single PR from `data/gtfs-refresh` and starts `ci` on that branch. The PR is a draft when the build or check failed. If nothing but `fetchedAt` moved, there is no PR, and an open refresh PR is closed. The workflow rewrites `data/gtfs-refresh` from `main` on every run, so don't push to it. When `test/scenario.test.ts` fails on a refresh, the fixture no longer matches the published schedule. Fix the fixture in its own PR.

**Summary of a regeneration.** `node scripts/gtfs-summary.mjs before.json after.json` prints Markdown listing the stations, trips, fares, calendars, routes and shapes that were added, removed or changed. It ignores `feed.fetchedAt`, so refetching the same feed is not a change. The refresh workflow uses it for the PR body. Under GitHub Actions it also writes `changed=true|false` and `version=<feed version>` to `$GITHUB_OUTPUT`. To see what a local regeneration did:

```sh
cp generated/caltrain.json /tmp/before.json
pnpm gtfs
node scripts/gtfs-summary.mjs /tmp/before.json generated/caltrain.json
```

## Reading any system's feed

```sh
pnpm --filter @caltrip/data system -- --system sprinter                       # download the system's source and read it
pnpm --filter @caltrip/data system -- --system sprinter --zip /path/feed.zip  # read a zip already on disk
```

Prints what the reader found and writes nothing:

```
system sprinter: Sprinter, rail, America/Los_Angeles, feed Version_20260926, dates not given
line sprinter:sprinter: SPRINTER, stops 20, 35.2 km, direction 0 Escondido, direction 1 Oceanside
totals: stops 20 (with platforms 0), trips 295 (with a label 295), patterns 1, calendars 33
fares: zones, adult prices 8, reduced prices 0
nothing skipped
```

Use it to check a new entry in `src/core/registry.ts` and `src/core/sources.ts`. The planned systems' zips are public and need no key. `caltrain` costs one 511 request; the other Bay systems come from 511's regional download, which this refuses. `--zip=<path>` is refused too.

## Not in the schedule yet

- **Connecting operators.** Only Caltrain (`CT`) is in the schedule. The connecting operators in 511 are `SC` (VTA), `BA` (BART), `SM` (SamTrans), `CE` (ACE), `AM` (Capitol Corridor) and `CR` (Santa Cruz METRO, Highway 17 Express; not `SC`). Their times in the fixture are illustrative.
- **Station facilities.** `Station.facilities` is `{}` for every station. There is no source yet: elevator *presence* is in the GTFS, but its *status* only comes from a live feed.
- **Tracks.** GTFS-Realtime doesn't carry them, and Caltrain's SIRI StopMonitoring has no platform names today (see Real time).
- **Facts beyond the timetable.** The brief's "Express SF–SJ in 59 min" doesn't match this schedule, where the fastest SF → San Jose Diridon run is 60 min. Copy should quote the GTFS or cite a source (WP5, `docs/facts.md`).

## Real time

`createLiveClient({ schedule: caltrain, apiKey })` polls trip updates, vehicle positions and alerts (three requests) and returns a `RealtimeSnapshot` in station terms. Without a key it replays the fixture scenario. Delays come from 511's absolute stop times against the schedule. A vehicle stopped at one of its stations is marked boarding. Caltrain's SIRI StopMonitoring carries no platform names today, so `withStopVisits` adds tracks only when 511 starts sending them. `test/fixtures/511/` holds feeds recorded on October 23, 2026 for the tests (and for `services/live`).

## Live in the browser

`services/live` polls 511 and serves one resumable SSE stream per station, per train, one for every vehicle and one for every alert on the line (`services/live/README.md`). `@caltrip/data/live/browser` follows one:

```ts
import { subscribe } from "@caltrip/data/live/browser";

const live = subscribe("san-jose-diridon", { baseUrl: import.meta.env.PUBLIC_LIVE_URL }); // or 526, "vehicles" or "alerts"
const state = useSyncExternalStore(live.listen, live.getSnapshot);                      // React 18 and 19
// state.view: StationView | TripView | VehiclesView | AlertsView; state.asOf, state.stale, state.source, state.status
live.close();
```

- **Topics.** A station id is a station stream, digits are a train (`526`, `"526"`; `"M143"` is 143), `"vehicles"` is the map's stream, and `"alerts"` is the line-wide alerts stream (`/sse/alerts`, an `AlertsView`: every current and planned alert, unfiltered, for the Alerts page and anything that matches alerts to a saved trip). A station or trip view carries only the alerts that touch it.
- **Payloads.** The views are the service's payloads with train numbers as numbers, so departures, alerts and vehicles have this package's types plus `direction`, `scheduledAt`, `expectedAt` and `destination`. A `LiveAlert`'s `affects` adds `agencyWide` and `elevators`: `[{id, stationId, name}]` when 511 names an elevator as the alert's stop (`SMT-01-NB`, "San Mateo Northbound"), with the station in `stationIds` too.
- **Resume.** The browser's own reconnects send `Last-Event-ID`. When it gives up (404, network) the client reopens with `?lastEventId=`, backing off from 3 s to 60 s. A patch that arrives with nothing to apply it to restarts the stream from a snapshot. `fetchNow(topic)` gives a first paint and its id. Pass it as `initial` to go live without a gap.
- **Fallback.** If no snapshot arrives within 3 s, or there is no `EventSource` (SSR), `view` is the fixture scenario: `source: "fixture"`, `stale: true`, rows keeping their own provenance. It covers the San Francisco and San Jose Diridon boards, the vehicles and the line's alerts; trips and other stations get `view: null`. With no `EventSource` a first-paint `initial` view stays, `status: "reconnecting"` and stale. Once the service has answered, a lost connection keeps its last view with `status: "reconnecting"` and `stale: true`, and never switches to the fixture.
- **`stale`** is the service's flag (a feed older than 90 s, rejected, or missing), or no connection, or the fixture.

The default `baseUrl` is `http://localhost:8787`, where `pnpm live:dev` runs the service.

## Tests

`pnpm --filter @caltrip/data check` runs `tsc` and vitest: the generic reader on two synthetic feeds (a commuter line and a light-rail network), Caltrain's parser on synthetic feeds and against the recorded outputs in `test/golden/`, queries against the generated schedule (holidays, after-midnight trains, fares, positions), the fixture against the GTFS, the live client against the recorded feeds, and the browser client against a fake EventSource.
