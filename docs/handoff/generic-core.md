# Handoff — `generic-core` thread

One model for every transit system in `@caltrip/data`, with Caltrain's schedule and the Bay network built through it. Nothing a rider sees changes, and no generated file is regenerated here. Design: [`superpowers/specs/2027-01-01-generic-core-design.md`](../superpowers/specs/2027-01-01-generic-core-design.md). How it works now: [`data.md`](../data.md) › Core.

## Shipped
- `packages/data/src/core/`: the model (`types.ts`), the registry of systems and regions (`registry.ts`), each system's feed (`sources.ts`), the single-agency GTFS reader (`read.ts`, `geo.ts`), fares (`fares.ts`, `read-fares.ts`) and the text summary (`summary.ts`).
- `packages/data/src/gtfs/`: `parseGtfs` is now `readSystem`, then the Caltrain view (`caltrain-view.ts`). Same signature, same result.
- `packages/data/src/network/types.ts`: the network's types are views of the core's, and its system lists come from the registry.
- `packages/data/scripts/`: `system.mjs` (`pnpm --filter @caltrip/data system`) reads any system's feed and prints what it found. `fetch.mjs` downloads a 511 or a plain URL source for it and for `gtfs.mjs`.
- `tools/map/`: `lib/network.mjs`, `lib/paths.mjs`, `lib/gtfs.mjs` and `check-assets.mjs` take the systems, the sources and the Bay box from `packages/data`.
- `.github/workflows/tiles.yml`: a PR that changes `core/registry.ts` runs the tiles dry run, since the Bay box lives there. Nothing to run after merging.

## How it was verified
On Node 24.23. The repo pins 26, which the machine did not have, so **CI is the first run on 26**.

- **Checks:** `pnpm --filter @caltrip/data check` passes, 282 tests. `pnpm --filter @caltrip/map-tools check` passes, 49 tests.
- **Goldens:** the first commit (`3db680f`) recorded whole outputs before any refactor: the schedule, the origin files, every fare, the network, its timetables and the search stops. They pass unchanged.
- **Mutations:** to show the goldens can fail, the old code was broken one change at a time, 53 ways. They caught all 53. A reviewer ran 16 again, all caught.
- **The real schedule, rebuilt:** a scratch script turned the committed `caltrain.json` back into GTFS tables and ran the old and the new `parseGtfs` on them. The two outputs are identical bytes: 31 stations, 257 trains, 17 shapes.
- **`pnpm verify`:** _the controller adds the result._

What the rebuilt schedule can't prove, because `caltrain.json` doesn't carry it:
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

## Not done: the same-bytes comparison on the real 511 feeds
Step 4 of the plan's Task 8. It needs the 511 key and spends two requests, and this session had no key. The goldens and the rebuilt schedule stand in for it, with the limits above. To run it, from this branch:

```bash
pnpm --filter @caltrip/map-tools corridor     # downloads CT-<day>.zip
pnpm --filter @caltrip/map-tools network      # downloads RG-<day>.zip and BART-<day>.zip
git checkout -- packages/data/generated apps/web/public/places apps/web/src/map/data
git worktree add /tmp/caltrip-before 3db680f
(cd /tmp/caltrip-before && pnpm install --frozen-lockfile)
```

The zips are in `tools/map/.cache/gtfs/`. Then, once in this tree and once in `/tmp/caltrip-before`, with the same absolute zip paths and the same `<day>` (`YYYY-MM-DD`):

```bash
pnpm --filter @caltrip/data gtfs -- --zip <CT zip>
pnpm --filter @caltrip/map-tools network -- --gtfs-rg=<RG zip> --gtfs-bart=<BART zip> --today=<day> --out=<a folder per tree>
pnpm --filter @caltrip/web build
```

Compare the two `packages/data/generated/caltrain.json` (only `fetchedAt` may differ), the two `--out` folders with `diff -r`, and `apps/web/dist/schedule` and `apps/web/dist/map/*.json` with `diff -r`. No difference is expected. Afterwards, `git checkout -- packages/data/generated` here and `git worktree remove /tmp/caltrip-before`.

## Decisions for the owner
1. **Zone fares with conditions.** A fare rule that names two zones and also a route, or a zone the ride must pass through, is priced as if it had no condition. Where two fares price the same zones, the later one wins. The old parser did both. _Depends on it:_ showing fares for a second system. Decide before then.
2. **Script sizes.** Map pages' scripts grew by 0.1 to 0.2 KB gzip, because the registry's `mode` and the pricing function now ship. All pages are inside their budgets. _Depends on it:_ nothing, unless the growth is unwanted; then the system lists go back to being written twice.
3. **The first weekly `gtfs-refresh` may fail** on one of the view's new checks (next section). _Depends on it:_ the site keeps its current schedule until the cause is fixed, and that schedule ends on 2027-01-31. Running the comparison above, or `gtfs-refresh` soon after merging, finds out early.
4. **Calls with no time are dropped** and noted, since filling one in would invent a time. _Depends on it:_ a feed that times only some stops will show fewer calls per trip. None of the five reads above had any.

No key is needed for this package. Live data for Metrolink, MTS and NCTD needs each agency's own key (the spec's "What follows").

## When the Caltrain refresh fails
The old parser lost or guessed data in these cases. Now `gtfs` stops, and `caltrain.json` stays as it was.

| message | what it means | where to fix it |
| --- | --- | --- |
| `Unknown Caltrain route X: its route_type is N, not one of the source's routeTypes` | the feed gives a route a type other than 2, so its trains would be missing | add the type to Caltrain's entry in `core/sources.ts` |
| `The feed's zone fares can't be read` | a price is blank or not in US dollars, or the prices are missing | look at `fare_attributes.txt`; the rule is in `core/read-fares.ts` |
| `Zones A-B have two fares, P and Q` | two zone ids carry one zone number at different prices | look at `farezone_attributes.txt` and the fare files; `readFares` in `gtfs/caltrain-view.ts` |
| `The feed has rows that can't be used: trip T: unknown route R` | a trip's route isn't in `routes.txt` | the feed's own error |
| `… trip T: no time at stop S` | a call has neither an arrival nor a departure | the feed's own error, or a decision on untimed calls in `core/read.ts` |
| `… trip T: fewer than two stops` | a trip has one usable call or none | the feed's own error |
| `… stop S: unknown parent station P` | a platform trains use names a station the feed doesn't have | the feed's own error |

A call at an unknown stop, and a route with a name the view doesn't know, failed before too.

## Illustrative
- The synthetic feeds in `packages/data/test/fixtures/` (`synthetic-commuter.ts`, `synthetic-lightrail.ts`, `caltrain-feed.ts`) and `tools/map/test/`: invented trains, times, stops and fares. They are used only in tests and never reach a build.
- The boxes for Los Angeles, San Diego and Sacramento in `core/registry.ts` are starting values. The package that first draws each region sets its box.

## Deviations from the spec
Listed in the spec under "As built", each with its reason.

## Known bugs and rough edges
- `pnpm --filter @caltrip/data gtfs -- --zip=<path>` still ignores the path and spends a 511 request. Use a space. The `system` command refuses that form.
- `frequencies.txt` isn't read. A trip that repeats by headway is read once, with no note.
- `readSystem` keeps the whole feed's calendars and shapes, including those of routes that aren't the system's.
- `tools/map/build-connections.mjs` keeps its own set of agencies that run trains (`RAIL_AGENCIES`), for connection cards.
