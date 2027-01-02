# Handoff — `sacramento-data` thread

SacRT's light rail as a region's files (#305, WP39). Nothing a rider sees changes. How it works: [`data.md`](../data.md) › Core, from Sources to A region's files.

## Shipped
- **The reader:** three settings on a source, in `packages/data/src/core/sources.ts` and `read.ts`: `byName`, `bothWays`, `headsigns: false`. Only SacRT's uses them. `noBoarding` on a stop where the feed lets nobody board or leave.
- **The registry:** `built` on each region. `BUILT_SYSTEMS`, `SYSTEMS` and `SystemId` are as they were.
- **The command:** `pnpm --filter @caltrip/data region -- --region sac` (`scripts/region.mjs`, `src/core/region.ts`), and for readers of the files `@caltrip/data/region` (`src/core/timetable.ts`): the types and `tripsOf`.
- **The files:** `packages/data/generated/sac/network.json` (5.3 KB gzip) and `timetable.json` (4.4 KB gzip; the limit is 60).
- **The refresh:** `.github/workflows/region-refresh.yml`. Run it once by hand after merging.
- **The fixture:** `packages/data/test/fixtures/sacrt/`, real rows cut from `January_2027`; its README says how.

## What the command prints
```
region sac: feed sacrt January_2027, 20270103 to 20270403
sacrt: 2 lines, 55 stations (49 with two platforms, 6 with one), 55 of 55 on a line, 693 trips, 3 calendars, fares none
sacrt:blue: Blue, 31 stations, to CRC Station, to Watt/I-80 Station
sacrt:gold: Gold, 30 stations, to Sacramento Valley Station, to Historic Folsom Station
sacrt:employee-platform-station: the feed lets nobody board or leave here
```

## For the packages that read these files
- **WP40:** `RegionNetwork` is `Network` with any system id. Once `SystemId` has `sacrt` the two fit without a cast.
- **WP41, WP42:** a trip's last call isn't a departure. `tripsOf` gives every trip written out; its destination is its last stop. Platforms are in `network.json`.
- **WP45:** draw `shape` and `back.apart`. Don't draw `back.shape` as well: it runs beside `shape` nearly all the way.
- **WP46:** place a direction-1 train on `back.shape`, with `back.stops`. On `shape` it would be drawn on 8th Street while it runs on 7th.
- **WP48:** trip ids and platform ids are the feed's own.

## Calls made here
Each is a **(call)**, open to correction.
1. **A station's id comes from its name:** `sacrt:8th-k-station`. The Bay's come from stop ids. These will be in addresses, and a renamed station gets a new one.
2. **A station sits midway between its platforms,** as the Bay's do.
3. **"Station" stays in the names,** as the feed has it ("Sunrise Station").
4. **Only stops its own trains call at are grouped,** so a bus stop of the same name can't join a station.
5. **25 m** is how far apart two directions' tracks must be to count as different streets. Any figure from 12 to 30 m finds the same places in this feed. Where direction 1 runs about 100 m past direction 0's end at a terminal, that is a piece too.
6. **Trips are written as 10 patterns and their starts,** with the feed's trip ids.
7. **`weekday` in `about`** is the feed's first Wednesday without a holiday, not one near today, so the same feed gives the same ranks.
8. **`operators` is empty.** It holds 511's ids, and 511 doesn't carry this feed.
9. **The command fails rather than lose data,** as the Caltrain view does, and leaves files alone when only the fetch is new.
10. **Ranks are computed by the Bay's own function,** imported from `tools/map/lib/network.mjs`, not by a second copy.
11. **Two exports for the files and one for the types** in `packages/data/package.json`, so the next package can import them.
12. **`sacrt` stays in `PLANNED_SYSTEMS`** until WP40 widens the app's list; the region's `built` is what says it has data.

## Deviations from the spec
- **The brief says the reader leaves one-way stations on no line.** That is true of the Bay's builder. This reader already listed every station of both directions, so `bothWays` adds only the track. The brief's result holds: all 55 are on a line.
- **St Rose of Lima Park** is a single because only direction 1 stops there. The track beside it is used both ways. The design says the two directions use different streets at all six.

## For the owner
- **"Employee Platform Station".** The feed lets nobody board or leave there, which the design didn't know. It is kept and marked. Show it or leave it out? Asked on #305.

## Known rough edges
- The counts aren't checked in the weekly refresh. If SacRT changes how it ends stop names, each platform would become a station; the PR's report shows that ("0 with two platforms"), and the check fails for names ending "(NB)" and the like.
- `packages/data/README.md` doesn't list the command; it is outside this package's paths.
