# Handoff — `generic-core` thread

One model for every transit system in `@caltrip/data`, with Caltrain's schedule built through its reader. The Bay network's builder uses its registry, sources and types. Nothing a rider sees changes, and no generated file is regenerated here. Design: [`superpowers/specs/2027-01-01-generic-core-design.md`](../superpowers/specs/2027-01-01-generic-core-design.md). How it works now: [`data.md`](../data.md) › Core.

## Shipped
- `packages/data/src/core/`: the model (`types.ts`), the registry of systems and regions (`registry.ts`), each system's feed (`sources.ts`), the single-agency GTFS reader (`read.ts`, `geo.ts`), fares (`fares.ts`, `read-fares.ts`) and the text summary (`summary.ts`).
- `packages/data/src/gtfs/`: `parseGtfs` is now `readSystem`, then the Caltrain view (`caltrain-view.ts`). Same signature, same result.
- `packages/data/src/network/types.ts`: the network's types are views of the core's, and its system lists come from the registry.
- `packages/data/scripts/`: `system.mjs` (`pnpm --filter @caltrip/data system`) reads any system's feed and prints what it found. `fetch.mjs` downloads a 511 or a plain URL source for it and for `gtfs.mjs`, and `args.mjs` reads their flags: both refuse `--zip=<path>` and a `--zip` with no path before anything is downloaded.
- `tools/map/`: `lib/network.mjs`, `lib/paths.mjs`, `lib/gtfs.mjs` and `check-assets.mjs` take the systems, the sources and the Bay box from `packages/data`.
- `.github/workflows/tiles.yml`: a PR that changes `core/registry.ts` runs the tiles dry run, since the Bay box lives there. Nothing to run after merging.

## How it was verified
On Node 26.15.1, the version the repo pins, on a devbox on 2027-01-02: both checks, `pnpm verify` and the comparison on the real 511 feeds. Nothing needed a fix. The package was built on a laptop with Node 24.23, and what ran only there says so.

- **Checks:** `pnpm --filter @caltrip/data check` passes, 292 tests. `pnpm --filter @caltrip/map-tools check` passes, 49 tests. The two tests that start a script under Node's `--permission` flags (`system.test.ts`, `gtfs-script.test.ts`) pass on 26 as they are.
- **The real 511 feeds:** the old and the new code write the same bytes from the same zips (below).
- **Goldens:** the first commit (`3db680f`) recorded whole outputs before any refactor: the schedule, the origin files, every fare, the network, its timetables and the search stops. They pass unchanged.
- **Mutations** (Node 24.23): to show the goldens can fail, the old code was broken one change at a time, 53 ways. They caught all 53. A reviewer ran 16 again, all caught.
- **The real schedule, rebuilt** (Node 24.23, before the real feeds could be read): a scratch script turned the committed `caltrain.json` back into GTFS tables and ran the old and the new `parseGtfs` on them. The two outputs are identical bytes: 31 stations, 257 trains, 17 shapes.
- **`pnpm verify`** green on the finished branch (build, check, qa:browser with --no-js, the @core browser tests), on Node 26.15.1 and before that on 24.23. The rebuilt-schedule comparison and the script sizes below were taken on 24.23, on the last code commit.

- **Caltrain's route types:** the committed `network.json` lists all five Caltrain routes, and its builder keeps only Caltrain routes of type 2. That file was built on 2026-12-28, so every one of them was type 2 in that day's regional feed.

What the rebuilt schedule can't prove, because `caltrain.json` doesn't carry it. The comparison on the real feeds covers each of these as far as that day's feeds hold it:
- Row order: the rows come already sorted. The goldens' larger feed covers the sorting.
- Raw text: quoting, a byte-order mark, line endings, unpadded times, seconds, blank times, colour case and blank colours.
- Full shapes and coordinates: shapes are already simplified and rounded, and each platform sits at its station's position.
- Real names: "Caltrain Station", "Northbound", "Southbound" and "Elevator:" are put back by rule. Any other wording is lost.
- `trip_short_name` beyond its number, `trip_headsign`, and every other column the schedule drops.
- The feed's own zone ids and names, and zones with no number.
- Fare ids and how fares share rules. The currency is assumed to be US dollars.
- Anything the old parser ignored or refused: other files, calls at unknown stops, stations in two zones, unknown routes.

## Real feeds
Metrolink's, MTS's, NCTD's and SacRT's public zips, read with the `system` command on 2027-01-01. Nothing from them is committed.

```
system metrolink: Metrolink, rail, America/Los_Angeles, feed 20260505, 20260505 to 20360501
line metrolink:av-line: AV Line, stops 13, 110.5 km, direction 0 Lancaster, direction 1 L.A. Union Station
line metrolink:ie-oc-line: IE-OC Line, stops 16, 153.4 km, direction 0 Laguna Niguel / Mission Viejo, direction 1 San Bernardino - Downtown
line metrolink:oc-line: OC Line, stops 15, 129.3 km, direction 0 Laguna Niguel / Mission Viejo, direction 1 L.A. Union Station
line metrolink:riv-line: RIV Line, stops 7, 85.0 km, direction 0 Riverside - Downtown, direction 1 L.A. Union Station
line metrolink:sb-line: SB Line, stops 18, 98.0 km, direction 0 Redlands - University, direction 1 San Bernardino - Downtown
line metrolink:vc-line: VC Line, stops 12, 105.2 km, direction 0 Ventura - East, direction 1 L.A. Union Station
line metrolink:91-pv-line: 91-PV Line, stops 12, 124.2 km, direction 0 Perris - South, direction 1 L.A. Union Station
totals: stops 67 (with platforms 0), trips 270 (with a label 270), patterns 7, calendars 13
fares: zones, adult prices 4410, reduced prices 0
nothing skipped
```

```
system trolley: San Diego Trolley, tram, America/Los_Angeles, feed Generated on 20261110, 20260906 to 20270130
line trolley:blue: Blue, stops 36, 48.8 km, direction 0 UTC, direction 1 San Ysidro
line trolley:copper: Copper, stops 4, 6.0 km, direction 0 Santee, direction 1 El Cajon
line trolley:green: Green, stops 24, 32.7 km, direction 0 El Cajon, direction 1 12th & Imperial
line trolley:orange: Orange, stops 19, 26.9 km, direction 0 El Cajon, direction 1 Courthouse
line trolley:silver: Silver, stops 9, 4.9 km, direction 0 Downtown/Conv Ctr Loop, direction 1 unnamed
totals: stops 64 (with platforms 64), trips 2264 (with a label 0), patterns 5, calendars 46
fares: none, adult prices 0, reduced prices 0
nothing skipped
line trolley:silver: trip 19636758 runs against the line's stop order
(and the same for 17 more Silver trips)
```

Coaster and Sprinter as they read after this PR's corrections:

```
system coaster: Coaster, rail, America/Los_Angeles, feed Version_20260926, dates not given
line coaster:coaster: COASTER, stops 16, 65.5 km, direction 0 Oceanside, direction 1 San Diego
totals: stops 16 (with platforms 0), trips 116 (with a label 116), patterns 2, calendars 33
fares: zones, adult prices 8, reduced prices 0
nothing skipped
```

```
system sprinter: Sprinter, rail, America/Los_Angeles, feed Version_20260926, dates not given
line sprinter:sprinter: SPRINTER, stops 20, 35.2 km, direction 0 Escondido, direction 1 Oceanside
totals: stops 20 (with platforms 0), trips 295 (with a label 295), patterns 1, calendars 33
fares: zones, adult prices 8, reduced prices 0
nothing skipped
```

```
system sacrt: SacRT light rail, tram, America/Los_Angeles, feed January_2027, 20270103 to 20270403
line sacrt:gold: Gold, stops 54, 36.1 km, direction 0 Gold Line To Sacramento Valley Station, direction 1 Gold Line To Historic Folsom
line sacrt:blue: Blue, stops 59, 32.5 km, direction 0 BLUE LINE TO CRC, direction 1 BLUE LINE TO WATT I-80
totals: stops 104 (with platforms 0), trips 693 (with a label 0), patterns 2, calendars 3
fares: none, adult prices 0, reduced prices 0
nothing skipped
```

What they showed:
- **Fares:** Metrolink and NCTD publish zone fares the reader reads. It reads none for the Trolley or SacRT, so those two price nothing. Coaster and Sprinter share NCTD's fare table, so each shows the same 8 prices. None was checked against a published fare.
- **Silver is a loop.** Its 18 listed trips pass the stops in another order than the line lists them, because a loop has no single order along its shape. No trip is lost. Drawing it needs a rule for loops.
- **Stops are stations only on the Trolley.** All 64 of its stops have platforms under them. The other feeds have none with platforms, so each stop is a bare row of `stops.txt`. Coaster's 16, Sprinter's 20 and SacRT's 104 may therefore count a station once per platform. The summary can't tell; check the names before drawing them, and merge if so.
- **NCTD lists a route with no trips:** `498`, a second COASTER route. It made an empty line. A route with no trips now makes none, and keeps its pattern, which is why Coaster has two patterns.
- **Sprinter also picked Coaster's trains.** Its source now takes tram route types only.
- **SacRT's feed moved.** `iportal.sacrt.com` no longer connects; its Transit Data Portal links `apps.sacrt.com`.
- **Direction names are raw headsigns**, the most common each way: "BLUE LINE TO CRC". Metrolink's SB Line is named for Redlands and San Bernardino. They need tidying before a rider reads them.

## The same-bytes comparison on the real 511 feeds
Run on 2027-01-02, on Node 26.15.1: the old code at `3db680f` (the first commit, before any refactor) against the finished branch at `d61eac7`. It spent two 511 requests, one for each 511 feed. **The only difference is the time of the run, `fetchedAt`.**

| feed | version | zip, sha256 |
| --- | --- | --- |
| Caltrain (511, `CT`) | `20261113`, 2026-01-31 to 2027-01-31 | `ebdcabd7c18c…` |
| Regional (511, `RG`) | none given; the builder uses the zip's hash | `19bcd546da61…` |
| BART's own | `72` | `6f254a5d3d4c…` |

The downloads, once, in this tree. The files they wrote were then put back:

```bash
pnpm --filter @caltrip/map-tools corridor     # CT-2027-01-02.zip
pnpm --filter @caltrip/map-tools network      # RG-2027-01-02.zip and BART-2027-01-02.zip
git checkout -- packages/data/generated apps/web/public/places apps/web/src/map/data
git worktree add /tmp/caltrip-before 3db680f
(cd /tmp/caltrip-before && pnpm install --frozen-lockfile)
```

Then in each tree, with the same zips from `tools/map/.cache/gtfs/`. Every command exited 0 in both:

```bash
pnpm --filter @caltrip/data gtfs -- --zip <CT zip>
pnpm --filter @caltrip/map-tools network -- --gtfs-rg=<RG zip> --gtfs-bart=<BART zip> --today=2027-01-02 --out=<a folder per tree>
pnpm --filter @caltrip/web build
```

`gtfs` read 31 stations, 257 trains and 17 shapes in both. `network` read service dates 2027-01-06 and 2027-01-02, and 455 timetable trips, in both.

| compared | result |
| --- | --- |
| `packages/data/generated/caltrain.json` | one line differs, `feed`, and in it only `fetchedAt` |
| the `--out` folders (`network.json`, `network-timetables.json`, `stops.json`), `diff -r` | no difference |
| `apps/web/dist/schedule`, 31 files, `diff -r` | no difference |
| `apps/web/dist/map/*.json`, `diff -r` | `diagram.json` and `network.json` the same; `timetable.json` differs, only in the `fetchedAt` it copies from `caltrain.json` |

The plan expected no difference in `dist/map`, and missed that `timetable.json` carries `fetchedAt`. To rule out anything else, the old tree's `caltrain.json` was given the new tree's `fetchedAt`, which made the two files the same bytes, and the old tree was built again: `diff -r` of `dist/map/*.json` and of `dist/schedule` then printed nothing.

Each tree's web build read its own fresh `caltrain.json` and the committed network files. The fresh network files were compared as the builder wrote them. Nothing generated is committed.

## Decisions for the owner
1. **Zone fares with conditions.** A fare rule that names two zones and also a route, or a zone the ride must pass through, is priced as if it had no condition. Where two fares price the same zones, the later one wins; reduced fares take the last row too. The old parser did all of this. Zone pairs are keyed `from-to`, so when two rules' pairs make the same key (`A-B` to `C`, `A` to `B-C`) the policy is `none` rather than one pair's price for both. _Depends on it:_ showing fares for a second system. Decide before then.
2. **Script sizes.** 69 of 286 pages' scripts grew, each by 0.1 to 0.3 KB gzip, because the registry's `mode` and the pricing function now ship. Measured on `pnpm build:e2e`, before the refactor and on the finished branch:

   | page | before | after | budget |
   | --- | --- | --- | --- |
   | `/map/` | 72.2 | 72.5 | 90 |
   | `/map/<station>/` | 70.8 | 71.0 | 90 |
   | `/map/lines/` | 64.1 | 64.3 | 90 |
   | `/` | 43.5 | 43.6 | 45 |
   | `/stations/` | 28.8 | 28.9 | 45 |
   | `/systems/<id>/` | 22.5 | 22.6 | 45 |

   Every page is in budget; the home page has 1.4 KB of its 45 KB left. _Depends on it:_ nothing, unless the growth is unwanted. Writing the system lists twice again would take back the registry's `mode`, but not the pricing function, which the map needs to price a ride through the policy.
3. **A later `gtfs-refresh` may fail** on one of the view's new checks (next section). The real feed passes them all today: version `20261113`, read on 2027-01-02, and the schedule it gives is the committed one but for `fetchedAt`. That feed ends on 2027-01-31, so the one that replaces it is the first the checks haven't seen. _Depends on it:_ if that one fails, the site keeps its current schedule, which ends the same day, until the cause is fixed.
4. **Calls with no time are dropped** and noted, since filling one in would invent a time. _Depends on it:_ a feed that times only some stops will show fewer calls per trip. None of the five reads above had any.

No key is needed for this package. Live data for Metrolink, MTS and NCTD needs each agency's own key (the spec's "What follows").

## When the Caltrain refresh fails
`gtfs` stops with one of these messages, and `caltrain.json` stays as it was. In most of these cases the old parser went on, with lost or guessed data; in two it read the feed correctly.

| message | what it means | what the old parser did | where to fix it |
| --- | --- | --- | --- |
| `The feed's zone fares can't be read` | a price is blank or not in US dollars, or the prices are missing | guessed or lost: a blank price became $0, another currency was taken for dollars, missing prices left no fares | look at `fare_attributes.txt`; the rule is in `core/read-fares.ts` |
| the same | two pairs of zone ids with hyphens make one key | read it correctly, since it keyed fares by zone number | the key in `core/read-fares.ts` and `core/fares.ts` |
| `Zones A-B have two fares, P and Q` | two zone ids carry one zone number at different prices | guessed: took the later fare | look at `farezone_attributes.txt` and the fare files; `readFares` in `gtfs/caltrain-view.ts` |
| `The feed has rows that can't be used: trip T: unknown route R` | a trip's route isn't in `routes.txt` | lost: wrote the train with no service | the feed's own error |
| `… trip T: no time at stop S` | a call has neither an arrival nor a departure | guessed: wrote 00:00 | the feed's own error, or a decision on untimed calls in `core/read.ts` |
| `… trip T: fewer than two stops` | a trip has one usable call or none | wrote a train with one call as it was; one with none crashed it | the feed's own error |

These failed before too, some in other words: a call at an unknown stop, a train at a platform whose station isn't in the feed (now `… stop S: unknown parent station P`), a route with a name the view doesn't know (`Unknown Caltrain route X`), and a station whose platforms are in two fare zones or none. A route's type doesn't matter: every route in Caltrain's feed is read, as before.

## Illustrative
- The synthetic feeds in `packages/data/test/fixtures/` (`synthetic-commuter.ts`, `synthetic-lightrail.ts`, `caltrain-feed.ts`) and `tools/map/test/`: invented trains, times, stops and fares. They are used only in tests and never reach a build.
- The boxes for Los Angeles, San Diego and Sacramento in `core/registry.ts` are starting values. The package that first draws each region sets its box.

## Deviations from the spec
Listed in the spec under "As built", each with its reason.

## Known bugs and rough edges
- A feed with no `direction_id` has every trip in direction 0. The only sign is an entry in `lineNotes` for each trip that runs against the line's stop order.
- The network builder still picks Caltrain's own routes by type 2 (`tools/map/lib/network.mjs`), as it did before. A Caltrain route published with another type would be in the schedule, and missing from `network.json`'s route ids, with no message.
- In the generic `fareBetween`, a zone pair no rule names can still get a price if its ids hold hyphens and its key is that of a pair a rule does name. The reader compares rules with each other, not with every zone in the feed. Caltrain's schedule is not affected: the view prices only pairs a rule names.
- `frequencies.txt` isn't read. A trip that repeats by headway is read once, with no note.
- `readSystem` keeps the whole feed's calendars and shapes, including those of routes that aren't the system's.
- `tools/map/build-connections.mjs` keeps its own set of agencies that run trains (`RAIL_AGENCIES`), for connection cards.

## Work for others
- **The map's owner; open an issue.** `apps/web/src/baymap/lines/` still holds ordered lists of the six systems, outside this package's paths: `SYSTEM_ORDER` in `strip.ts`, and `ORDER` in `StationCard.tsx` and in `LineStrip.tsx`. They should come from `SYSTEMS`. `DEFAULT_ON` in `model.ts` is a copy on purpose, to keep the network module out of a lazy chunk, and a test holds it to the registry; check the script sizes before replacing the others.
- **The package that merges the two readers.** They make ids from names differently: `slug` in `packages/data/src/gtfs/tables.ts` drops an accented letter, and the one in `tools/map/lib/network.mjs` keeps the letter without its accent ("José" gives `jos` and `jose`). Once both read one system, a station could get two ids. Neither changes here, since the generated files must keep their bytes.
