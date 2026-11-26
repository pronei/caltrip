# Handoff — `network-data` thread (WP15, Map M1, #174)

Network data for every rail and ferry system a Caltrain rider can change to, refreshed weekly from 511's regional GTFS, and basemap tiles for the whole Bay. Also fixes #128 (connections from one Thursday) and #164 (place search without `stops.json`, and no 404 page). Plan: `docs/superpowers/plans/2026-11-24-map-m1-network-data.md`.

## Shipped

- **Types** `packages/data/src/network/` (`types.ts`, `index.ts`): `SystemId`, `SYSTEMS`, `SYSTEM_NAME`, `SYSTEM_DEFAULT_ON`, `NetworkLine`, `NetworkStation`, `NetworkSystem`, `Network`, `NetworkTrip`, `NetworkTimetables`, `lineById`, `interchangesOf`, exactly as the plan names them. Exported at `@caltrip/data/network` and from the package root; the JSON at `@caltrip/data/generated/network.json` and `…/network-timetables.json`. Tests: `packages/data/test/network.test.ts` (the lookups, and the committed network: Caltrain, BART, VTA and Muni have lines; Millbrae → BART; Diridon and Mountain View → VTA; Caltrain has 30 stops).
- **Builder** `tools/map/lib/network.mjs` (pure) and `tools/map/build-network.mjs` (CLI: `pnpm --filter @caltrip/map-tools network`, `--gtfs-rg=`, `--out=`, `--today=`). It writes `packages/data/generated/network.json`, `network-timetables.json` and `apps/web/public/places/stops.json`. Rules are in `docs/data.md` › Network. It replaces `build-stops.mjs` and `.github/workflows/stops.yml`, both deleted.
- **Interchange exceptions** `tools/map/interchanges.json`: `{ "add": {}, "remove": {} }`. Empty: the 450 m rule alone gives the expected ones.
- **Connections** `tools/map/build-connections.mjs`: service dates from the feed (`serviceDates` and `feedRange` in `lib/gtfs.mjs`), `days` and `more` on each card, `--out` and `--today`, ties broken by id. `Connection` in `packages/data/src/types.ts` gains optional `days` and `more`. The station page (`apps/web/src/pages/stations/[id].astro`) ends a card's line with "· weekdays" or "· weekends", links "+N more on <agency>", and names both dates in words under the cards.
- **Tiles**: `BAY_BBOX` in `tools/map/lib/paths.mjs` (lon −123.1…−121.2, lat 36.9…38.3). `build-tiles.mjs` uses it. `apps/web/public/map/dev.pmtiles` was rebuilt at 0.55 MB. The hosted archive was built and uploaded by the `tiles` workflow from this branch ([run 45742308210](https://github.com/pronei/caltrip/actions/runs/45742308210)): 8.3 MB, z7–14, Protomaps build 20261125, same object name. A ranged request from `https://caltrip.pages.dev` answers 206 with `Access-Control-Allow-Origin`, and the archive header reads bounds −123.1, 36.9, −121.2, 38.3.
- **Weekly refresh** `.github/workflows/network-refresh.yml` runs Mondays 13:00 UTC and by hand. It makes one 511 request, runs `network` and `connections`, rebuilds from the cache and fails unless the bytes match, summarises the change (`tools/map/network-summary.mjs`: lines and stations per system, interchanges, routes added and removed per station), runs `pnpm build && pnpm check`, and opens or updates one PR from `data/network-refresh`. A run that only moves the service dates opens no PR. It is the only weekly job for this data.
- **Checks** `tools/map/check-assets.mjs` prints every budget and fails on these:
  - a missing `network.json`, `network-timetables.json` or `stops.json`;
  - an empty Caltrain, BART, VTA or Muni;
  - stops out of order, or stops that aren't stations of their system;
  - a coordinate outside the Bay box;
  - an interchange key that isn't a Caltrain station;
  - connection cards without days;
  - dev tiles that don't cover the Bay box.
- **#164**:
  - `apps/web/src/lib/places.ts` `loadStops` resolves to `[]` on any failure (HTTP error, non-JSON body, no network) and tries again next time.
  - `apps/web/src/pages/sw.js.ts` `activate` copies `/places/*` from older caches before deleting them.
  - `apps/web/src/pages/404.astro` is new, so Pages answers unknown paths with a real 404.
  - Tests: `apps/web/test/places-load.test.ts`, `apps/web/test/sw-places.test.ts`.
- **Tool tests** `tools/map/test/`: `build-network.test.mjs`, `build-connections.test.mjs`, `service-dates.test.mjs`, `bay-box.test.mjs`. All run on an invented regional feed (`fixture-zip.mjs` › `regional()`), with no key and no network.

## The first real build

It came from the `network-refresh` workflow run on this branch through a temporary `push` trigger and an artifact upload. Both are removed in the PR. There were four runs, one 511 request each:

| Run | Result |
| --- | --- |
| 45742453030 | Failed: the feed has no `feed_info.txt` version |
| 45742639303 | Built. Exposed VTA's event routes, non-public yard stops and ferry codes as names |
| 45743837025 | Built. Exposed Commute.org shuttles under a rail route type |
| 45744177948 | Built and committed. The rebuild from the same feed was byte-identical |

The committed build: feed fingerprint `sha256:eec1525b6eae`, service dates Wed 2026-11-25 and Sat 2026-11-28, `network.json` 23.0 KB gzip, timetables 7.5 KB, stops 2.2 KB.

### What the feed held

| System | 511 operators | Lines | Stations | Shapes | Notes |
| --- | --- | --- | --- | --- | --- |
| Caltrain | CT | 1 | 30 | from `corridor.json` | Route ids `CT:Express`, `CT:Limited`, `CT:Local Weekday`, `CT:Local Weekend`, `CT:South County` |
| BART | BA | 6: Blue, Green, Grey (OAK), Orange, Red, Yellow | 50 | yes | A route per direction (`BA:Red-N`, `BA:Red-S`), one line per colour |
| VTA light rail | SC | 3: Blue, Green, Orange | 59 | yes | `Event-Green`, `Event-Orange` and `Event-Special` left out |
| Muni Metro | SF | 6: J, K, L, M, N, T | 145 | yes | Surface stops count as stations |
| Ferries | SB (SF Bay Ferry), GF (Golden Gate Ferry) | 12 (Golden Gate 5, SF Bay Ferry 7) | 15 | yes: 11 lines have shape points between their stops; the 250 m Oakland Alameda Water Shuttle is a 2-point line, straight with or without a shape | South San Francisco has no trips on the three service dates; it is built from its longest shape on any day and has no timetable rows |
| Regional rail | CE (ACE), AM (Capitol Corridor) | 2 | 20 | yes | Capitol Corridor is clipped at the Bay box (Fairfield–Vacaville is its last station inside) and publishes no `route_color` (drawn in ink) |

Timetables hold 474 trips:

| Line | Trips |
| --- | --- |
| Oakland Alameda Water Shuttle | 115 |
| Oakland & Alameda | 68 |
| Capitol Corridor | 52 |
| Larkspur | 47 |
| Vallejo | 43 |
| Richmond | 40 |
| Alameda Seaplane | 38 |
| Harbor Bay | 23 |
| Sausalito | 21 |
| Tiburon | 10 |
| Triangle | 7 |
| ACE | 6 |
| Angel Island | 4 |

Interchanges, from the 450 m rule alone:

| Caltrain station | Connects to |
| --- | --- |
| Millbrae | BART |
| Mountain View | VTA |
| Tamien | VTA |
| San Jose Diridon | VTA, regional rail |
| Santa Clara | regional rail |
| San Francisco | Muni |
| 22nd Street | Muni |
| Bayshore | Muni |

### Open checks this package owns (design spec › Open checks)

- **The wider tiles stay under 40 MB:** yes, 8.3 MB at z7–14. No zoom was cut outside the corridor.
- **Are Golden Gate Ferry, ACE and Capitol Corridor in 511's regional GTFS, with shapes?** All three are there with shapes: Golden Gate Ferry has 5 routes (18 to 51 shape points each), ACE 1 (195 points after simplifying), Capitol Corridor 1 (213). Stop-to-stop drawing remains only as a fallback for a route without a shape.

### #128, checked by hand against the feed

These five stations come from the committed `connections.json` for Wed Nov 25 and Sat Nov 28. "Trips" counts calls within 350 m on both days together.

| Station | Cards |
| --- | --- |
| San Francisco | Muni Metro N, T (daily, 737); Muni buses 30, 45, 15, 91 (daily, 822); Mission Bay TMA shuttles West, East, TC (weekdays, 82) |
| Millbrae | BART Red, Yellow (daily, 242); SamTrans ECR, 292, 397 (daily, 451); Commute.org MBC, BPT, BAY, NFC shuttles (weekdays, 54); SamTrans 713 (weekdays, 4) |
| Palo Alto | VTA 22, Rapid 522, 21 (daily, 627); SamTrans ECR, 281, 280, 296O, 397 (daily, 515); Dumbarton Express DB (weekdays, 38); Commute.org M1 Shuttle (weekdays, 8) |
| Mountain View | VTA Orange Line (daily, 217); VTA 21, 40 (daily, 186); VTA 51, 52 (weekdays, 105); MVgo B, C, A, D (weekdays, 70); MV Community Shuttle GRAY, RED (weekdays, 44); **GRAY WE, RED WE (weekends, 14), which the one-Thursday build dropped** |
| San Jose Diridon | VTA Green Line (daily, 235); Capitol Corridor (daily, 28); ACE (weekdays, 4); VTA Rapid 500, 22, Rapid 522, 68, 64A, 64B (daily, 1,284); VTA Rapid 568 (weekdays, 56) |

Compared with the Oct 22 snapshot, Tamien lost VTA School 256 (under 4 calls on either day). The radius stays 350 m: every route expected at these five stations is inside it.

## Stubbed or deferred

- The map's Area sheet (`apps/web/src/map/sheets.tsx`, not in this package's paths) shows the cards' summaries without days or the "+N more" link. WP16 redraws the sheet.
- Today's map draws none of the network. WP16 and WP17 read it.
- No real bus card has `more` this week: once cards split by days, none names over six routes. The fixture covers it (`build-connections.test.mjs`).
- `StationSearchIsland.tsx` still waits for `loadStops()` before "Use my location" answers. The wait can no longer fail. Offline, the worker answers at once from cache or with an error, so it doesn't hang.

## Deviations from the spec

- **Stop ids:** the plan expected stop ids with operator prefixes (`BA:MLBR`). 511's regional bundle prefixes route ids but mostly not stop ids: BART platforms are `900101` with `mtc:…` parents, and Caltrain's are `70021`. `stopIds` copy them as written, as the plan asks, so station slugs come from those ids (`bart:12th-st-oakland-city-center-bart`, `vta:64747`).
- **`about.version`:** the feed has no `feed_info.txt` version, so `about.version` is the zip's SHA-256 fingerprint. A local feed with `feed_info` still uses its own version.
- **`about.built`:** this is the build day (`2026-11-25`), not a timestamp, so a rebuild on the same day is byte-identical.
- **Caltrain `alongM`:** placed on the simplified line with the same forward walk as every other line, rather than copied from `corridor.json`'s `measure`. This keeps `alongM ≤ lengthM`; the two differ by metres.
- **`SOURCES`:**
  - extended route types count as basic ones, and BART also accepts type 2;
  - VTA skips `Event-*` routes;
  - ferries and rail use long names, while ids still come from short names;
  - stops with no pickup and no drop-off are left out.
  Each follows from what the real feed held.
- **Connection kinds:** only BART, ACE, Capitol Corridor, Muni and VTA count as rail, because 511 files Commute.org shuttles under a rail route type.
- **Connection cards:** a card is one agency, mode *and* days, so a weekend-only route gets its own card. `tripsToday` is now `trips` (both days).
- **Specs edited to match:**
  - `docs/data.md` (Network; Places › other agencies' stations and the app);
  - `docs/map.md` › Data, plus the three stale tile numbers in › Stack and › Performance budget;
  - `tools/map/README.md`.

## Known bugs and rough edges

- Muni surface stations are named by intersection ("Judah St & 19th Ave"). Directional pairs merge within 250 m by name; pairs named differently stay two stations.
- Two ferry operators' numeric stop ids could collide after the prefix is dropped. Today they don't. If they ever do, the second gets `-2`: deterministic, but not stable across feeds.

## Noticed outside scope

- `apps/web/scripts/qa-browser.mjs` only accepts routes with an `index.html`, so it can't open `/404` (`404.html`). The 404 screenshots here came from a throwaway copy at `dist/404/index.html`. Filed as #184.
- `docs/handoff/place-search-2.md` and `docs/roadmap/wp13-search-2.md` still describe `build-stops.mjs` and the `stops` workflow. They are history, left as written.
