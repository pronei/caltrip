# Handoff — `stops-by-rank` thread (WP22, #203)

The map's second pass B: every system's stations appear by prominence as a rider zooms in. PR "map: stops appear by prominence" closes #203. Screenshots are in [`stops-by-rank/`](stops-by-rank/): Oakland at zoom 9, 11 and 13 (1440×900 light, 390×844 dark), and BART alone at the opening zoom at both sizes. They come from `e2e/map-stops.spec.ts` with `STOPS_SHOTS`, on the e2e build (fixture trains, the committed dev tiles). Every one of them is axe-clean (WCAG 2.2 A/AA) with Archivo loaded, in both themes.

## Shipped

- **Rank in the data, `tools/map/lib/network.mjs` › `ranks`, `partings`.** Every station of every system gets `rank: 0 | 1 | 2` (`NetworkStation.rank`, `packages/data/src/network/types.ts`). Nothing is typed by hand.
  - **Rank 0** is one of three things:
    - a place to change between systems. For Caltrain, a station in `interchanges`. For the others, a station within 450 m of another system's station, or its system's nearest to a Caltrain station that `interchanges.json` adds it to (a `remove` there takes the rank away from both sides).
    - a line's first or last stop.
    - a station where two of its system's lines part: the ends of every stretch two lines share, in order. A stop one line skips doesn't end a stretch; lines that part and rejoin part twice; two lines crossing at one station make it a stretch of one.
  - **Rank 1** is a Caltrain Express stop (from `generated/caltrain.json`, passed in by `build-network.mjs`). For the other systems it is a station on two or more lines, or in the busiest third by weekday trips (below).
  - **Rank 2** is the rest.
  - `check-assets.mjs` requires every station to have a rank, every line's ends to be 0, and every Caltrain station in `interchanges` to be 0.
  - Tests on the fixture feed (`tools/map/test/build-network.test.mjs`; the fixture now has ACE and the Capitol Corridor sharing three stations and parting) cover every case: an interchange, a terminus and a junction are 0; Express, two lines and the busiest third are 1; a quiet single-line stop is 2; both override directions; and the same ranks from the rows reversed. Further tests on the rule alone shuffle the order of stations, lines and systems.
- **`packages/data/generated/network.json`, rebuilt on the devbox** (owner's decision on #203). It took one 511 request; the feed is `sha256:7555233b6ac7`, service dates Dec 9 (weekday) and Dec 5 (Saturday). It is 23.2 KB gzip (the budget is 150 KB). A rebuild from the cached feed writes the same bytes (checked by SHA-256 on all three files). `network-timetables.json` and `stops.json` changed with the feed.
- **Two stops, one station: the `sameName` function in `network.mjs`.** Names are now compared without a last word "Station", so ACE's "Fremont Station" and the Capitol Corridor's "Fremont" (4 m apart) are one station. That station is where the two lines part, so it is rank 0. Regional rail goes from 20 stations to 19; no other system changes.
- **Rank on the page.** `baymap/server.ts` › `PageStation.rank` carries each station's rank to `/map/network.json`.
- **The table, `baymap/labels.ts` › `SHOW_FROM`.** These are the final values, unchanged from the brief's start values:

  | | Rank 0 | Rank 1 | Rank 2 |
  | --- | --- | --- | --- |
  | Caltrain mark | always (8) | always (8) | from 9.5 |
  | Caltrain name | always (8) | from 9.5 | from 11 |
  | Other systems' mark | from 9.5 | from 11 | from 12 |
  | Other systems' name | from 10.6 | from 12 | from 13 |

  - `showsAt(what, system, rank, zoom, solo)` reads the table. A system that is the only one on takes Caltrain's row.
  - `THRESHOLDS` and `stageOf` mark the zooms where something changes.
  - `labels.test.ts` walks zoom 8 to 15 in steps of 0.1 for every system, rank and switch state. The set shown never shrinks, a name never comes before its mark, and a lower rank never shows later than a higher one.
- **The layers, `baymap/controller.ts`, `network.ts` › `stopFeatures`, `labels.ts` › `stationFeatures`, `style.ts`.**
  - The controller pushes the `stations` and `stops` sources again only when the zoom crosses a threshold. Each push holds only the marks shown at that zoom, each with `named`.
  - Other systems' stops are now symbols drawn from an image per system and theme (`STOP_ICON`, `stopIconSvg`: a `surface` dot in the system's ring, sized as the circles were). A mark arriving therefore fades in like a name.
  - MapLibre's `fadeDuration` is the `roll` token (180 ms), and 0 under reduced motion, now including when that setting changes mid-visit (`setReducedMotion`).
  - Other systems' names sort by rank in collisions, as Caltrain's already did.
  - Layer ids and order are unchanged, so the traffic and theme tests elsewhere still find `system-stops` and `stations`.
- **Browser tests, `apps/web/e2e/map-stops.spec.ts`**, each at 1440×900 and 390×844:
  - BART's drawn stops at zoom 9, 10, 11.5 and 13 match the network file's stations of the allowed ranks in view exactly, with every rank in view each time. BART names at 10, 11, 12.5 and 14 show no rank before its time, and the rank just allowed is drawn.
  - With only BART on, its ranks 0 and 1 are drawn at the opening zoom.
  - No two station names overlap at any whole zoom from 8 to 15, with the default systems and with every system on. Label boxes are read from MapLibre's collision grid, since no public API has them.
  - The fade is 180 ms with motion and 0 without.
  - axe, Archivo and screenshots in both themes.
  - All 126 map browser tests pass locally.

## Stubbed or deferred

- Nothing in this package's paths.

## Deviations from the spec

- **"Busiest third" with ties.** The brief doesn't say how ties count. Stations with the same weekday trips share a place, as in a competition: the place is 1 plus the number of stations with more trips. A station is in the busiest third when its place is within the first third and some station of its system has fewer trips.
  - A strict cut ("at most a third have as many or more") gave regional rail no rank 1 at all, because seven Capitol Corridor stops tie at 30 trips.
  - Counting "fewer than a third have more" made VTA's southern Blue Line rank 1 on 137 trips against the Green Line's 136.
  - `docs/data.md` › Network › Rank says this.
- **Express names at the opening view.** Following the table, Caltrain's rank-1 names start at 9.5. The Bay framing opens at 9.4 at 1440×900 and 8.6 at 390×844, so Express stops are marked there but named a step in. Before, the far band named them. Only rank 0 (places to change, San Francisco and Gilroy) is named at the opening zoom. If the owner wants Express named from the start, make `SHOW_FROM.caltrain.name[1]` `ALWAYS`; the walk test still holds.
- **"The lower rank number wins, for every system."** That holds within each name layer. Across systems, Caltrain's names layer sits above the others', so a Caltrain name beats another system's of any rank, as before. One shared layer would need one `text-variable-anchor` for both, and that property can't vary by feature. `docs/map.md` says so.
- **Not in the brief: the "Station" suffix merge** above. It is small, and it makes the Fremont–Centerville station where ACE and the Capitol Corridor meet rank 0 instead of two rank-2 stations.

## How the rule reads, with numbers

These are ranks 0/1/2 by system, for this week's feed:

| System | Stations | 0 | 1 | 2 |
| --- | --- | --- | --- | --- |
| Caltrain | 30 | 9 | 6 | 15 |
| BART | 50 | 20 | 19 | 11 |
| VTA | 59 | 15 | 12 | 32 |
| Muni | 145 | 25 | 36 | 84 |
| Ferries | 15 | 14 | 0 | 1 |
| Regional rail | 19 | 8 | 5 | 6 |

- **Caltrain.** Rank 0: San Francisco, 22nd Street, Bayshore, Millbrae, Mountain View, Santa Clara, San Jose Diridon, Tamien, Gilroy. Rank 1: South San Francisco, San Mateo, Hillsdale, Redwood City, Palo Alto, Sunnyvale. Millbrae, San Francisco and San Jose Diridon are 0 and Palo Alto is 1, as the issue asks.
- **BART: the busiest third adds nothing (the owner's open question).**
  - The 16 busiest BART stations (Coliseum on 696 weekday trips, the San Francisco trunk on 502, Oakland's core on 416, the Oakland airport stop on 370, Bay Fair on 328) are all rank 0 already or on two lines.
  - The cut falls at a tie: the next group (Lake Merritt, San Leandro, Fruitvale, on 326 trips) shares place 17 of 50, and the third ends at 16.7.
  - So BART's rank 1 is exactly "on two or more lines" (19 stations). Rank 2 is the eleven single-line stations short of a line's end: the Yellow line from Rockridge to Pittsburg Center, and Castro Valley and West Dublin.
  - It reads well at zoom 11: the trunk and the branches' shared track fill in first, and the single-line ends a step later. If the owner wants BART to thin further, "busiest third" is not the lever; the "two lines" clause is.
- **VTA.** Same as BART: rank 1 is the shared North First and downtown track. Downtown Civic Center is rank 0 this week only because the seasonal **Holly Trolley** (new in this feed, Convention Center to Civic Center) ends there. It goes when the trolley leaves the feed.
- **Regional rail.** The busiest third makes the Capitol Corridor's stops north of Oakland rank 1 (30 weekday trips each against ACE's 8). ACE's own stops and Hayward are rank 2.
- **Ferries.** All rank 0 except **Vallejo, rank 2.** The Vallejo line is drawn from its longest trip, San Francisco to Vallejo and on to Mare Island, so Mare Island is the line's end. Vallejo, the busier terminal (27 trips), is mid-line. Its trips aren't in the busiest five of 15. The brief's rule as written; a "line's end" that counted where most trips end would fix it.

## The regional-rail stop ids (item 7)

- **The question:** 86 of 441 regional-rail stop ids in the daytime recording are not in the network file.
- **Reproduced:** on the committed replay (`services/live/testdata/bay/`, the recording's first six polls, trimmed), 62 of 312 are missing (`go run ./cmd/feedstat measure`).
- **What they are:** every missing id is one of five Capitol Corridor stations: Davis `74328`, Sacramento `74722`, Roseville `74778`, Rocklin `74756` and Auburn `74276`. All lie north of the Bay box's edge (lat 38.3; they run from 38.54 to 38.90).
- **Verdict: rightly absent.** The map's box ends there (the tiles' box too). A train beyond it is counted as unplaced by the live service, never drawn on the wrong line. ACE has no missing ids (Stockton is inside the box).

## Known bugs and rough edges

- **Muni's platforms of one stop are often two stations** (#225). Examples are "Metro Castro Station/Downtown" and ".../Outbound", or "Church St & Duboce Ave" and "Duboce Ave & Church St". They draw two marks a few metres apart, and one name loses the collision. Fixing it changes station ids, so it is its own rule.
- **Muni's names are the feed's** ("Balboa Park BART/Mezzanine Level", "Van Ness Station Outbound"). They are long, and at zoom 11 and over in San Francisco some lose collisions to Caltrain's and BART's. Nothing overlaps.
- **Vallejo is rank 2** (above).

## Noticed outside scope

- `docs/handoff/live-systems-measurement.md` › The daytime recording still says WP22 looks into the regional-rail ids. The answer is above; that table can point here.
- `apps/web/src/map/data/connections.json` and the per-station corridors weren't rebuilt from this feed: they are outside this package, and the Monday `network-refresh` workflow rebuilds both. Monday's run also carries `rank` once this is on `main`.
