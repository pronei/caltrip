# Data layer

`packages/data` (`@caltrip/data`, no React): types, the schedule, queries, fixtures and the live service's browser client. Everything a screen shows comes through it. Imports, conventions and regeneration are in [`packages/data/README.md`](../packages/data/README.md); types in `src/types.ts`, `src/live/views.ts` and `src/network/types.ts`.

| file | what it specifies |
| --- | --- |
| [`data/scenario.md`](data/scenario.md) | the fixture scenario: October 22, 2026, 5:57 PM |
| [`data/places.md`](data/places.md) | place search: the gazetteer, BART and VTA stops |
| [`data/network.md`](data/network.md) | the network file (systems, lines, stations, rank, interchanges, timetables) and the Lines diagram's layout |

## Sources

- **Schedule:** 511's GTFS, `operator_id=CT`, into `generated/caltrain.json`, refreshed weekly by `gtfs-refresh`. Its `feed` holds the version, the fetch date and the last day covered; the web build sets them as a constant (`apps/web/src/lib/timetable-feed.ts`) for the timetable's row in the sources card.
- **Network and connections:** 511's regional GTFS, `operator_id=RG`, weekly by `network-refresh`. Other operators: `BA` BART, `SC` VTA, `SF` Muni, `SM` SamTrans, `CE` ACE, `AM` Capitol Corridor, `SB` and `GF` ferries, `CR` Santa Cruz METRO (Highway 17 Express; not in 511's regional feed).
- **Live:** `services/live` only. The browser never calls 511.

## Rules

- **Every object that reaches a screen carries `provenance`** (`schedule`, `live`, `illustrative`), printed through the kit's Provenance.
- Network vehicles and connection departures also carry `source`: `reported` or `live`, `estimated`, `timetable`.
- Times are `HH:MM` on the service day and may pass 24:00.
- `ConnectionSystem.note` and a network row's `note` carry only a reason of the service's own; the page has the words for a silent system.
- The schedule, network and layout JSON never go into an island bundle.

## Pair queries (`src/gtfs/pair.ts`)

One implementation for the build and the islands, over `ScheduleData` or an origin file through `pairSource()`. Each returns `PairTrip`s with service-day times and `departsAt` in epoch ms.

| query | returns |
| --- | --- |
| `nextTrips(src, from, to, at, { departedWithin?, limit? })` | trains leaving at or after `at`, across yesterday's, today's and tomorrow's service days |
| `lastDeparture(src, from, to, at)` | the last train of the service day in effect: yesterday's while one of its trains has yet to leave; between services, the last that left |
| `firstDeparture(src, from, to, at)` | when service resumes |
| `tripsOn(src, from, to, date)` | one service day's trains in order |

- `origin` and `terminus` are the train's whole run's ends.
- `skipped` counts stations between the two where another train calls that service day, so Stanford and a weekday Broadway never count.
- Calendars add and remove dates (holidays), and times count from noon minus 12 h, so wall-clock times hold across DST. The feed ends 2027-01-31.

## Per-origin schedule files

`/schedule/<station>.json`, one per station (31), from `originFile()`: that station's trains with onward stops, grouped by calendar, plus fares and the feed version. `stops` start at the file's station; `origin` is where the train started. The largest is about 11 KB gzip. Past 30, split a file by service day.

## How the web app reads it

`apps/web/src/lib/schedule.ts` is the only door, at build time. Pages render no moment; islands read the clock after hydration and lazy-load `lib/trips.ts` or `lib/hero.ts`, which fetch the origin's file. Islands get plain props. Fixtures render only with `PUBLIC_SCENARIO=1`. Components that take `now` also take `timeZone` (`America/Los_Angeles`).
