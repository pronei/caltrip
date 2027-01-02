# A generic core: one model for every system, Caltrain read through a view

Date: 2027-01-01. Status: approved by the owner, 2027-01-01, and built on the branch `data/generic-core`. Where the code differs from the design, see [As built](#as-built); the plan is [`docs/superpowers/plans/2027-01-01-generic-core.md`](../plans/2027-01-01-generic-core.md).

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction.

## Intent

Caltrip is to serve anybody in California who lives in a supported region (the Bay Area, Los Angeles, San Diego, Sacramento). They open it "to plan the next ride from the closest transit system entry point (stop or station) to the destination which could be closest to a stop/station within the same transit system or in a neighboring" one. **(owner, 2027-01-01)**

The code can't hold that today. It has two models that don't meet:

- **The Caltrain model** (`packages/data/src/types.ts`, `generated/caltrain.json`). A train has a number, one of five fixed services (`express | limited | local | weekend | south-county`) and a direction that is `nb` or `sb`. A station has a fare zone 1 to 6 and an Express flag. Fares are a table of zone pairs. Eleven kit components, about forty web files, the Go live service and its wire format are written in these words.
- **The network model** (`packages/data/src/network/types.ts`, `generated/network.json`). Systems, lines and stations for the map, from 511's regional feed. `SystemId` is a closed set of six. Only ferries and regional rail carry trips with times. The table of where each system comes from (`SOURCES` in `tools/map/lib/network.mjs`) knows only 511 operator ids.

This package adds the one model both can be read from, and rebuilds the two existing files through it without changing a byte a rider's browser or the live service receives. It is the first step; regions, new systems and the planner are later packages built on it. **(owner: "can we first make the core types generic?")**

## Goals

1. **One core model** in `@caltrip/data`: region, system, line, stop, trip, calendar, fare policy. Every system, Caltrain included, is described in it.
2. **A registry of systems and regions as data**, replacing the three places that list systems by hand today: the `SYSTEMS`, `SYSTEM_NAME` and `SYSTEM_DEFAULT_ON` constants, and `SOURCES` in the map tools.
3. **Caltrain's schedule built through the core.** `parseGtfs` becomes two steps: a generic GTFS reader that returns a core system, and a Caltrain view that turns it into today's `ScheduleData`.
4. **The network described by the core.** The `Network*` types become views of core types, and `readNetwork` takes its list of systems from the registry. It stays its own reader (see "The network through the core").
5. **Fares as a policy per system**, with one function that prices a ride between two stops. **(owner: "New systems should have a generic sub-system for fares if it's better")**
6. **A GTFS source that isn't 511.** The feed loader takes a source that is either a 511 operator or a plain URL, so a later package can read Metrolink's, MTS's, NCTD's or SacRT's schedule.
7. **Proof that the core is generic**, on feeds that aren't Caltrain's (see Acceptance).

## Non-goals

- Any change a rider can see. No screen, kit component, page, URL or copy changes.
- Any change to the Go live service or its wire format. It keeps reading `caltrain.json` and `network.json`, which don't change.
- Building or committing data for a new region. The registry names the planned systems; nothing is fetched for them in production and no generated file for them is committed.
- Trips with times for BART, Muni Metro and VTA. They stay positions-only as today. Emitting full timetables for frequent systems is the planner's package, along with where that much data is kept.
- The planner, routing or transfers.
- Regions in URLs, a region switch, per-region map tiles or place search.
- Live feeds from any agency outside 511, and the keys they need.
- LA Metro. **(owner: "let's skip LA Metro for now since I haven't got API access to it's feeds yet")** The registry has no entry for it; adding one later needs no type change.
- Buses. **(owner: "rail only for now")** The core's `mode` has a `bus` value so they can be added without another type change, but no bus system is registered and the map's rule that buses never qualify stands.
- Moving the site from Cloudflare Pages to a Worker. That is decided in the planner's design, when server code is needed. **(call; owner raised it as "probably")**

## Anti-goals

The work has failed, even if it runs, if any of these is true:

- A generated file that production reads changes by a byte for a reason other than a newer feed.
- A fare is shown that the agency didn't publish. A system whose feed has no fare data has the policy `none` and prices nothing.
- A synthetic fixture's times, stops or fares reach a build. Fixtures live under `test/` and are labelled synthetic in the file.
- The Caltrain words (`nb`, `sb`, `express`, zone numbers) leak into the core. They live only in the Caltrain view.
- An agency's logo or wordmark is added.

## Constraints

- Node 26, pnpm 10.28; no new runtime dependency in `@caltrip/data`.
- The schedule JSON never goes into an island bundle. The registry is small and may; nothing else from the core may be imported by an island's first script. Script budgets (`apps/web/scripts/script-size.mjs`) must not move.
- 511 allows 60 requests an hour per key. The build scripts already spend one or two a run; this package adds none.
- Builds are deterministic today (sorted, rounded, one item per line). The core keeps that.
- Every time shown says whether it is from the schedule or live; the core keeps `provenance` where the current types have it.
- Starts after WP37 (#293) and WP38 (#294) merge, since both touch the system lists. **(owner: "After WP37 and WP38 if they're not done")**

## Approaches

Three were considered.

1. **Core plus adapter (picked).** A new generic model built for every system; today's Caltrain and network types become thin views derived from it. Screens and the kit don't change now; each moves to the core when it first has to show a train that isn't Caltrain's. About one package. Cost: two vocabularies exist for a while.
2. **Widen in place.** Keep both models and open their fixed lists: service and system become ids with a lookup table, direction 0 or 1 with labels, zone optional. About one package, but it edits most screens and kit components and still leaves two models, so the planner would need the core anyway.
3. **One model everywhere.** Delete the Caltrain types and move every screen, kit component and the live service at once. Two to three packages, and it churns working screens just before the release check (WP6, #72).

The owner picked the first **(owner, 2027-01-01: "A")**. Its test is hard and cheap: the same feed must produce the same files.

## The design

### The model

Sketched here; exact names and file layout are the builder's.

```ts
type Mode = "rail" | "metro" | "tram" | "ferry" | "bus";

interface Region {
  id: string;                 // "bay" | "la" | "sd" | "sac"
  name: string;
  bbox: [west: number, south: number, east: number, north: number];
  systems: string[];          // a system may be in more than one region
}

interface System {
  id: string;                 // "caltrain", "bart", "coaster"
  name: string;               // in words, never a mark
  mode: Mode;
  timezone: string;
  lines: Line[];
  stops: Stop[];
  patterns: { id: string; name: string }[];   // one per route in the feed: its id and the name riders read
  fares: FarePolicy;
}

interface Line {
  id: string;                 // "<system>:<slug>"; Caltrain's one line stays "caltrain"
  name: string;
  color: string;              // the agency's, or "" when it publishes none
  routes: { id: string; color: string; textColor: string }[];   // as the feed publishes each
  directions: [string, string];   // what a rider calls direction 0 and 1
  routeIds: string[];
  shape: LngLat[];
  lengthM: number;
  stops: { stop: string; alongM: number }[];
}

interface Stop {
  id: string;                 // "<system>:<slug>"; Caltrain's keep the app's bare ids
  name: string;
  lon: number;
  lat: number;
  rank: 0 | 1 | 2;
  fareZone?: string;          // the feed's own zone id, not a number
  stopIds: string[];          // platforms and parent, as the feed writes them
  parentId?: string;          // the feed's parent station, when it has one
  platforms?: { id: string; name: string }[];   // as the feed names them
}

interface Trip {
  id: string;
  line: string;
  direction: 0 | 1;
  label?: string;             // what riders call it: a train number ("523"); absent on most metros
  pattern?: string;           // an id from the system's patterns
  routeId: string;            // the feed's own, kept so a view or a live feed can match it
  shapeId?: string;
  calendar: string;
  stops: { stop: string; departs: HHMM; arrives?: HHMM }[];
}
```

Calendars keep today's `ScheduleCalendar` shape. A trip's `id` is the feed's `trip_id`.

- **The core keeps what the feed says** (route, shape, parent and platform ids, per-route colours), so a view can rebuild today's files from it and a live feed can be matched to it later. **(call)**
- **A system may be several agencies.** `ferry` (two operators) and `rail` (ACE and Capitol Corridor) stay grouped as they are in `network.json`. A grouped system has one timezone and the fare policy `none`. **(call)**

- **Regions are views, not walls (call).** A region is a box and a list of systems. Nothing in a system says which region it belongs to, so Metrolink can sit in both Los Angeles and San Diego (it meets Coaster at Oceanside), and a later planner follows interchanges rather than region borders.
- **Amtrak.** The owner's rule leaves out "amtrak or modes that connect systems in different regions". Pacific Surfliner and the San Joaquins are not registered. Capitol Corridor and ACE stay exactly as they are on the Bay map today, as the `rail` system **(call: removing a system riders already see is a visible change, which this package doesn't make; the owner can drop it in the planner's design)**.
- **Direction** is GTFS's `direction_id`. "Northbound" and "Southbound" are Caltrain's labels for 0 and 1, in its line's `directions`; the strings `nb` and `sb` exist only in the Caltrain view.
- **Interchanges** stay where they are (`network.interchanges`, keyed by Caltrain station). A general stop-to-stop interchange list is the planner's.

### The registry

One data module in `@caltrip/data`, read by the app, the map tools and (later) the live service's build. Per system: id, name, mode, where its schedule comes from, how its routes are picked out of that feed (today's `routeTypes`, `shortNames`, `skip`, `groupBy`, `name` options move here unchanged), whether it is on by default on the map, and whether it is built yet.

```ts
type Source =
  | { kind: "511"; feed: string; operators: string[] }   // the 511 download ("RG", "CT") and the operators read from it; needs TRANSIT_511_API_KEY
  | { kind: "url"; url: string };                         // a public GTFS zip, no key
```

A 511 source names the download and the agencies inside it, because the Bay's systems are all filtered out of one regional download (`RG`) and a download per operator would spend more of the quota and change ids (`RG` prefixes them, `BA:Red-N`). Caltrain has two entries as today: its schedule from `CT`, and its place in the network from `corridor.json`. In `network.json` a system's `operators` is the 511 source's list, and `[]` for a `url` source. **(call)**

Registered and built: `caltrain`, `bart`, `vta`, `muni`, `ferry`, `rail`, under region `bay`. Registered as planned, not built: Metrolink (`la`, `sd`), MTS Trolley, Coaster and Sprinter (`sd`), SacRT light rail (`sac`). A planned system is skipped by every build script and never reaches a page.

`SystemId`, `SYSTEMS`, `SYSTEM_NAME` and `SYSTEM_DEFAULT_ON` stay exported with the same values, now derived from the registry's built Bay systems, so the 43 map files that use them compile unchanged. **(call)**

A system's colour is not in the registry: it stays a token (`system-bart`, …) in `packages/ui/src/tokens/tokens.json`. Tokens for planned systems are added by the package that first draws them.

### Caltrain through the core

`parseGtfs(files, opts)` keeps its signature and result. Inside it becomes:

1. `readSystem(files, entry)`: any single-agency GTFS feed to a core `System` plus its trips, calendars and shapes. Nothing in it mentions Caltrain. Its patterns are the feed's routes, one each.
2. `caltrainSchedule(system, files, …)`: the view. It also gets the raw files, for the tables only Caltrain's feed has (`farezone_attributes.txt`, `rider_categories.txt`, `fare_rider_categories.txt`, elevator rows). It owns every Caltrain convention now spread through `parse.ts`: `direction_id` to `nb`/`sb`, route to service, the digits of `trip_short_name` as the number, "Zone 3-…" to 3, the `SHORT` names, stripping "Caltrain Station", the Express flag, platforms by "Northbound"/"Southbound" in their names, elevators, and north-to-south order.

`ScheduleData`, `ScheduleStation`, `ScheduleTrain`, `Train`, `Service`, `Direction` and the per-origin files (`origin.ts`, `pair.ts`) are unchanged.

### The network through the core

`NetworkSystem`, `NetworkLine`, `NetworkStation` and `NetworkTrip` become views of the core types (a `Pick`, a rename of `stops` to `stations` where the file uses that word, and so on), so their JSON is what it is today. `readNetwork` takes its sources from the registry instead of the `SOURCES` constant. Caltrain's line and stations still come from `corridor.json`.

`readNetwork` does not call `readSystem`. It reads many agencies out of one streamed regional zip, merges stops by distance, and rounds and simplifies differently (5 decimals and 15 m against 6 and 4 m); one reader can't produce both files' bytes without a switch for each difference. So there are two readers and one model: `readNetwork` for 511's regional bundle, `readSystem` for a single agency's feed, which is what every system outside the Bay publishes. Folding them together is for the package that first draws a non-511 system on the map. **(call)**

### Fares

```ts
type FarePolicy =
  | { kind: "none" }
  | { kind: "flat"; adult: number; reduced?: Record<string, number> }
  | { kind: "zones"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> }  // "from-to" zone ids
  | { kind: "pairs"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> }; // "from-to" stop ids

function fareBetween(system: System, from: string, to: string, rider?: string): Fare | undefined;
```

- The reader fills the policy from GTFS fares v1 (`fare_attributes.txt`, `fare_rules.txt`): one fare and no rules is `flat`; rules by zone are `zones`; anything it can't read is `none`. GTFS Fares v2 and distance-based fares are left for the package that first needs them; until then such a system is `none`. **(call)**
- Caltrain is `zones`. `ScheduleData.fares` and `reducedFares` and each origin file's `fares` are produced from the policy and come out as they are today.
- `fareBetween` returns `undefined` rather than a guess. A ride across two systems is two fares, one per leg; there is no transfer discount logic. **(call)**
- `Fare.zones` (a count of zones crossed) is Caltrain's; it stays on the Caltrain view's fare and becomes optional on the core's.

### Sources

`feed()` in `tools/map/lib/gtfs.mjs` and the fetch in `packages/data/scripts/gtfs.mjs` take a registry `Source`. A `url` source downloads without a key and caches like a 511 one. Never print a 511 URL: it carries the key.

## Acceptance

1. **Same bytes.** From one Caltrain feed zip, `pnpm --filter @caltrip/data gtfs --zip <zip>` writes the same `caltrain.json` before and after the change, apart from `feed.fetchedAt`. (The flag takes a space; the script refuses `--zip=<zip>`.) From one regional zip on one `--today`, the network build writes the same `network.json`, `network-timetables.json` and `stops.json`. The first commit of the PR, before any refactor, adds golden outputs under `packages/data/test/` and `tools/map/test/`, built on `main` from the fixtures those tests already use; tests in each package's `check` compare whole outputs against them from then on. The builder also checks once by hand on a real feed and reports it in the handoff.
2. **Two synthetic systems read cleanly**, as test fixtures labelled synthetic: one shaped like a commuter line (one line, numbered trains, zone fares) and one shaped like a light-rail network (two lines that share track, no trip labels, a flat fare, directions that aren't north and south). The tests assert lines, stops, directions, patterns, trips and fares.
3. **Real feeds read cleanly.** A dev command (its name is the builder's) takes any GTFS zip and a registry entry and prints a summary: lines, stops, trips, directions, fare policy, and anything it had to skip. The builder runs it once on the public schedule zips of Metrolink, MTS, NCTD and SacRT and puts the four summaries in the handoff. Nothing from those runs is committed. A feed the reader can't handle is a finding to report, not a reason to special-case that agency in the core.
4. **Nothing moved.** `pnpm verify` green; script sizes within today's numbers; no diff under `services/live`, `packages/ui/src/components` or `apps/web/src/islands` beyond import paths.
5. **The registry is the only place that says which systems exist, what they are called and where they come from.** `SOURCES`, `SYSTEM_ORDER` and the `CALTRAIN` operator constant in `tools/map/lib/network.mjs`, `OPERATORS` in `packages/data/scripts/gtfs.mjs`, and the three constants in `network/types.ts` are gone or derived. Code that treats one system specially for a reason of its own stays and is not a failure: BART's platform ids and Caltrain's rank rule in `network.mjs`, the BART and VTA stops in place search (`places/`, `searchStops`), `live/fallback.ts`, `check-assets.mjs` and `network-summary.mjs`.
6. `docs/data.md` describes the core, the registry, the views and the fare policy.

## Left to the builder

- File layout and names inside `packages/data/src` (a `core/` folder is the suggestion).
- How `parse.ts` is split, as long as `parseGtfs` keeps its signature.
- Whether the registry is TypeScript or JSON, as long as the `.mjs` map tools and the app both read the one copy.
- The exact view types for the network (`Pick`, mapped type or a written interface checked against the core).
- The synthetic fixtures' contents.

## Paths

Owns: `packages/data/src/**` (not `live/`), `packages/data/scripts/**`, `packages/data/test/**`, `packages/data/package.json`, `tools/map/lib/gtfs.mjs`, `tools/map/lib/network.mjs`, `tools/map/lib/paths.mjs` (`BAY_BBOX` comes from the registry's `bay` region, same numbers; the corridor's `BBOX` that place search uses is a different box and stays), `tools/map/build-network.mjs`, `tools/map/test/**`, `docs/data.md`, `packages/data/README.md`, `docs/handoff/generic-core.md`. About 1,500 changed lines, one PR. **(call)**

## As built

The design above is as approved. The code differs in these places:

- **`Stop.rank` is optional in the core.** Ranking needs every system in a region; a read of one feed can't do it. `NetworkStation` requires it.
- **Fares are two modules.** `core/fares.ts` prices a ride and ships with the map; `core/read-fares.ts` reads a feed's tables and is for build time only. `fareBetween` takes a policy and two ends, not a system and two ids.
- **`ReadOptions.keepUnserved`.** The reader keeps only stops that trips call at. Stanford has no scheduled trips and must stay in `caltrain.json`, so the Caltrain view asks for the rest.
- **`SystemFeed.lineNotes`, apart from `notes`.** South County trains run past the end of the line's shape, so they can't be ordered along it. Nothing is lost, and the view fails only on `notes`.
- **A station whose platforms are in two zones has no zone of its own.** Picking one would be guessing a fare.
- **The view fails the build in more cases than the old parser did:** any note from the reader, zone fares that can't be read, and two prices for one pair of zone numbers. Most replace a silent loss or a guess. Two refuse what the old parser read correctly: a train with one call, and zone ids with hyphens whose pairs share a key. The handoff lists each case.
- **A source's `routeTypes` is optional.** Without it, routes of every type are the system's. Only Caltrain's source leaves it out, since the old parser read every route in the feed.
- **Zone pairs that share a key price nothing.** Keys are `from-to`, so `A-B` to `C` and `A` to `B-C` are one key. When a feed's rules have both, the policy is `none`.
- **A route with no trips makes no line**, where each route is a line. It stays in `patterns`. A system read as one line lists it there.
- **`platforms[].fareZone`.** Each platform keeps the zone the feed gives it, which the model above leaves out. The Caltrain view reads zones from it.
- **The registry and the sources are two modules**, not one. `core/registry.ts` may reach a page; `core/sources.ts` is for build time only.
- **Script sizes moved.** 69 of 286 pages grew, each by 0.1 to 0.3 KB gzip, and every page is in budget. The home page has 1.4 KB of its 45 KB left.
- **The `gtfs` and `system` commands refuse `--zip=<path>`** and a `--zip` with no path, where `gtfs` used to go on to a download.
- **The `system` command refuses 511's regional download.** `readSystem` can't tell the agencies in it apart; `readNetwork` reads it.
- **SacRT's URL is `https://apps.sacrt.com/gtfs/srtd/google_transit.zip`.** The first one, on `iportal.sacrt.com`, no longer connects.

## What follows, not designed here

In the order the owner's answers suggest; each needs its own design.

1. **Regions in the site**: one site with regions **(owner)**, region in the URL, a map box, tiles and place search per region.
2. **A first new region.** Sacramento needs no key for live data as far as a web search shows, which makes it the cheapest first; San Diego and Metrolink need keys the owner has yet to request (MTS, NCTD, Metrolink). Which goes first is the owner's.
3. **Live feeds outside 511** in `services/live`: a source per agency, each with its own key and limit.
4. **The planner**: full timetables for every system, interchanges between any two systems, routing with transfers, and where it runs (browser, the live service, or a Worker).
5. **Screens and kit on the core**: each moves when it first shows a train that isn't Caltrain's.
6. **Traffic per region**: same TomTom usage for one viewer if the service fetches the region being viewed. **(owner: Bay only for now; extend if usage is the same)**
