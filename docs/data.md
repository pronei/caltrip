# Data layer

`packages/data` (`@caltrip/data`, no React): types, the schedule, queries, fixtures and the live service's browser client. Everything a screen shows comes through it. Imports, conventions and regeneration are in [`packages/data/README.md`](../packages/data/README.md); types in `src/types.ts` (the Caltrain schedule), `src/live/views.ts`, `src/core/types.ts` (the model every system is described in, see [Core](#core)) and `src/network/types.ts` (views of the core's types).

| file | what it specifies |
| --- | --- |
| [`data/scenario.md`](data/scenario.md) | the fixture scenario: October 22, 2026, 5:57 PM |
| [`data/places.md`](data/places.md) | place search: the gazetteer, BART and VTA stops |
| [`data/network.md`](data/network.md) | the network file (systems, lines, stations, rank, interchanges, timetables) and the Lines diagram's layout |

## Sources

Which download each system comes from is one table, `src/core/sources.ts` ([Core](#core)).

- **Schedule:** 511's GTFS, `operator_id=CT`, read through the core into `generated/caltrain.json`, refreshed weekly by `gtfs-refresh`. Its `feed` holds the version, the fetch date and the last day covered; the web build sets them as a constant (`apps/web/src/lib/timetable-feed.ts`) for the timetable's row in the sources card.
- **Network and connections:** 511's regional GTFS, `operator_id=RG`, weekly by `network-refresh`. The network's systems, their order and their operators come from the registry and `sources.ts`; its types are views of the core's. Other operators: `BA` BART, `SC` VTA, `SF` Muni, `SM` SamTrans, `CE` ACE, `AM` Capitol Corridor, `SB` and `GF` ferries, `CR` Santa Cruz METRO (Highway 17 Express; not in 511's regional feed).
- **Live:** `services/live` only. The browser never calls 511.

## Core

`src/core/` describes any rail, metro, tram or ferry system in the same terms, whichever agency runs it. Caltrain's schedule is built through it. The Bay's network file has a builder of its own, which uses its registry, sources and types. No file in it may use a word that belongs to one agency, apart from the registry and the sources (`test/core-words.test.ts`).

| file | what it holds | may reach a browser |
| --- | --- | --- |
| `types.ts` | the model; types only | yes |
| `registry.ts` | the systems and regions (`@caltrip/data/core`) | yes |
| `fares.ts` | `fareBetween`, which prices a ride | yes |
| `sources.ts` | where each system's feed is and which of its routes are the system's | no |
| `read.ts` | `readSystem`, one agency's GTFS into the model | no |
| `read-fares.ts` | `readFarePolicy`, a feed's fare tables into a policy | no |
| `summary.ts` | what a read found, as text | no |
| `geo.ts` | distances along a line and where one track leaves another, for `read.ts` | no |
| `region.ts` | `buildRegion`, a region's reads into its two files; what a build refuses, reports and changed | types only |
| `timetable.ts` | the region files' types, and `tripsOf`, which writes a timetable's trips out (`@caltrip/data/region`) | yes |

### The model

- **Region:** an id, a name, a box, a list of system ids, and which of them are built.
- **System:** a name, a mode, a timezone, and its lines, stops, patterns and fare policy.
- **Line:** its routes' ids and colours, what each direction is called, a shape, and its stops with each one's distance along the shape. Directions are GTFS's `direction_id`, 0 and 1. `readSystem` names each by its most common headsign, which need not be the last stop's name, or by where its longest trip ends when there are no headsigns.
- **Stop:** a station with its platforms, or a bare stop where the feed has no stations. `fareZone` is the feed's own zone id. A station whose platforms are in two zones has none; each platform keeps its own. `rank` is set only when a network file is built. `noBoarding` marks a stop where the feed lets nobody board or leave at any call.
- **Trip:** a line, a direction, a calendar and its calls. `label` is what riders call it, such as a train number; many systems have none. `pattern` is one of the system's `patterns`, one per route of the feed that is the system's.
- **Fare policy:** see [Fares](#fares).

`readSystem` returns a `SystemFeed`: the system, its trips, and the whole feed's calendars and shapes, with two lists of remarks, and `back`, each line's track in direction 1, for a source that asks:

- **`notes`** say what was dropped: a call at a stop the feed doesn't have, a call with no time, a trip left with fewer than two calls, a trip on a route the feed doesn't have. A served platform whose station is missing is noted too; it is kept as a stop of its own.
- **`lineNotes`** say what could not be ordered: a trip that passes a line's stops in another order than the line lists them. Nothing is dropped for it. A loop gives these, and so does a trip that runs past the end of the line's shape.

Routes of other systems in the same feed are left out without a note. A route of the system's own that no kept trip runs on makes no line, but stays in `patterns`; where the whole system is one line, that line lists it.

### Registry and regions

Three lists, by what the repo has:

- **`BUILT_SYSTEMS`:** the Bay's six: Caltrain, BART, VTA light rail, Muni Metro, ferries and regional rail. `SYSTEMS` is this list, so its order is the order of the map's list and of `network.json`.
- **`OUTSIDE_SYSTEMS`:** systems outside the Bay with data in the repo: SacRT light rail.
- **`PLANNED_SYSTEMS`:** systems named ahead of their data: Metrolink, the San Diego Trolley, Coaster and Sprinter. No page shows them.

`SystemId`, `SYSTEM_NAME` and `SYSTEM_DEFAULT_ON` cover the first two. A screen takes a region's systems from its region object ([`screens/systems.md`](screens/systems.md)), not from `SYSTEMS`.

A region's `built` says which of its systems have data in the repo: the Bay's six, and `sacrt` for Sacramento. `SYSTEMS` stays the Bay's.

A region lists systems; a system doesn't name its region, so it can be in two. Metrolink is in Los Angeles and San Diego. The Bay's box is also the map tiles' box (`BAY_BBOX` in `tools/map/lib/paths.mjs`). The boxes for Los Angeles, San Diego and Sacramento are starting values.

To add a system, add an entry to the registry (`OUTSIDE_SYSTEMS` once its data is built) and one to `sources.ts`, then read its feed with the `system` command below.

### Sources

Each system has one source:

- **`511`:** a download by its id (`CT`, or `RG` for the regional one) and the agencies in it that make up the system. Needs `TRANSIT_511_API_KEY`.
- **`url`:** an agency's own public zip. Needs no key. All five systems outside the Bay use one.

Beside it is how the system's routes are picked from the feed: by route type, short name, or a name to skip. A source that lists no route types takes every type; only Caltrain's does, since its feed holds nothing else. Coaster and Sprinter share NCTD's one feed and differ by route type, rail and tram.

Three more settings are for feeds that say less than a rider needs. Only SacRT's source uses them:

- **`byName`:** the feed has a row per platform and no stations. Stops with the same name, once a trailing heading such as "(NB)" is off it, and within 250 m of each other are one station, in the middle of its platforms. Each platform keeps the feed's id, name and place. A stop with no other to join is a station of one platform.
- **`bothWays`:** the two directions use different streets somewhere. `back` holds direction 1's whole track, its stops in order along it, and `apart`: the pieces more than 25 m from the line's own track, each ending on it. Draw `shape` and `apart`; place a direction-1 train on `back.shape`. A line's `stops` always hold both directions'.
- **`headsigns: false`:** the headsigns aren't written for riders, so a direction is called by where its longest trip ends.

### Two readers

- **`readSystem`** reads a feed that one agency publishes, whole and in memory. Caltrain's schedule is built with it, and so is every system with a `url` source.
- **`readNetwork`** (`tools/map/lib/network.mjs`) reads 511's regional download, which holds many agencies. It streams the zip, merges stops by name and distance, ranks stations and rounds differently ([`data/network.md`](data/network.md)).

They stay apart because one reader could write both files' exact bytes only with a switch for each difference. Both take their systems from the registry and `sources.ts`.

### The Caltrain view

`parseGtfs` (`src/gtfs/parse.ts`) is `readSystem`, then `caltrainSchedule` (`src/gtfs/caltrain-view.ts`), which turns the result into `ScheduleData`. The view owns every Caltrain convention: a route's service, the train number, northbound and southbound, station and short names, zone numbers, the Express flag, lifts, reduced fares and the stations' north-to-south order. It reads the tables the core doesn't model from the feed itself. A station no train serves, such as Stanford, is kept.

**It fails the build rather than lose data.** Any entry in `notes` stops it. So does a route it has no service for, zone fares the reader can't read, and two prices for one pair of zone numbers. `lineNotes` don't: the view orders stations by the trains, not by the line.

### Fares

| kind | prices by | read from a feed when |
| --- | --- | --- |
| `none` | nothing | anything below doesn't hold |
| `flat` | one price | there is one fare and no rules |
| `zones` | the two stops' zones | the rules name an origin and a destination zone |
| `pairs` | the two stops | never yet: `fareBetween` prices it, no reader fills it |

- The reader takes GTFS fares v1 (`fare_attributes.txt`, `fare_rules.txt`) in US dollars. A blank price or another currency anywhere makes the whole policy `none`. Fares v2 isn't read.
- `fareBetween(policy, from, to, rider?)` returns `undefined` for what the policy doesn't price. A fare is never guessed.
- A zone rule's route or "contains" condition is ignored, and where two fares price the same zones the later row wins.
- Prices are keyed `from-to`. When two rules' zone pairs make the same key (`A-B` to `C`, `A` to `B-C`), the policy is `none`.
- The policy is the feed's, so two systems in one feed get the same one.
- Pricing (`core/fares.ts`) imports nothing at runtime, because the map's timetable chunk ships it. Reading (`core/read-fares.ts`) is for build time only. Caltrain's policy is made from the schedule's zone table (`src/gtfs/caltrain-fares.ts`).

### The `system` command

```sh
pnpm --filter @caltrip/data system -- --system trolley                       # download the system's source
pnpm --filter @caltrip/data system -- --system trolley --zip /path/feed.zip  # read a zip on disk
```

It prints the lines, stops, trips, fares and every note, and writes nothing. Without `--zip` it refuses `bart`, `vta`, `muni`, `ferry` and `rail`, which come from the regional download, and `caltrain` costs one 511 request.

### A region's files

```sh
pnpm --filter @caltrip/data region -- --region sac                       # download each system's feed
pnpm --filter @caltrip/data region -- --region sac --zip /path/feed.zip  # a zip on disk, for a region of one system
```

It writes two files to `generated/<region>/`, or to `--out <folder>`, and prints what it built and what changed. It needs no key, and refuses the Bay, whose files come from 511 and keep their own builders.

- **`network.json`** has the shape of the Bay's ([`data/network.md`](data/network.md)), so what reads one reads the other. A line also has `directions` ("to CRC Station") and `back`; a station also has `platforms` and, where it applies, `noBoarding`; a system has `fares`. Ids are made from names (`sacrt:12th-i-station`). `interchanges` is empty: it is keyed by Caltrain's stations. Ranks follow the Bay's rule, from the same function.
- **`timetable.json`** has each system's time zone, calendars and trips. Trips that run the same stations at the same intervals are one pattern, with each trip's id and start by calendar. `tripsOf` in `@caltrip/data/region` writes them out. A trip's destination is its last station. At most 60 KB gzip (Sacramento's is 4.4).
- **`about`,** the same in both, names every feed read with its agency, address, version, dates and the time it was fetched. `weekday` is the first Wednesday with no holiday; ranks count that day's trips. So the same feed always builds the same data.

**It writes nothing** when the reader dropped any row, a station is outside the region's box or on no line, or a direction isn't called by a station's name. When only the time of the fetch is new it leaves the files as they are.

**Weekly refresh.** `region-refresh` (`.github/workflows/region-refresh.yml`, Mondays 13:34 UTC and by hand) runs the command for Sacramento. When the files changed it runs `pnpm build && pnpm check` and opens or updates one PR from `data/region-refresh-sac`, a draft if the check failed. It needs no secret. It rewrites that branch from `main` on every run, so don't push to it.

**SacRT's data** is used under its licence, which can be withdrawn (`roadmap.md` › Decisions in force). If it is, these come down: `generated/sac/` and the test fixture `packages/data/test/fixtures/sacrt/`. SacRT is named in plain text, never with its logo.

To build another region, set its system's options in `sources.ts`, add the system to the region's `built`, and run the command.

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
