# Handoff: `place-search-2` thread (WP13, #106; closes #100 and #101)

## Shipped

One commit per milestone, in the issue's order.

1. **What shipped broken** (`356274b`)
   - **#100:** `planPair` in `apps/web/src/lib/places.ts`, used by the `?from=`/`?to=` effect in `PlanIsland.tsx` (the only part of that file touched). A lone end replaces that end of the rider's saved trip (`caltrip.savedTrip`), else of the page's default pair, and swaps if the two would be equal. With no usable end the page keeps what it rendered. Test: `apps/web/test/plan-query.test.ts`.
   - `loadQuery` forgets a failed import (`apps/web/test/places-load.test.ts`: red without the fix, green with it).
   - "Use my location": `aria-disabled` and ignored clicks; one `role="status"` line, always mounted, that receives "Finding your location…", the nearest station or the error copy; a failed chunk or file load says places need a connection (new `offline` copy).
2. **Gazetteer quality** (`e369836`): `tools/map/build-places.mjs` and `check-assets.mjs`; see the findings below. 1,490 places, 26.6 KB gzip, rebuilt byte for byte under a different locale.
3. **Ranking and far places** (`23f266c`): `FAR_METRES` and `reachOf`/`groupByReach`, `matchPlaces(…, far?)` in `packages/data/src/places`; grouped cards, one label per list, the far note on place cards, `useMemo` in the island.
4. **Offline** (`f31dbff`): `sw.js.ts` keeps `/places/*` network first. `apps/web/test/sw-places.test.ts` runs the generated worker against stubbed caches (3 of its 4 tests fail without the change).
5. **BART and VTA** (`5092f9b`)
   - `tools/map/build-stops.mjs` (+ `test/` with fixture zips built at run time), `.github/workflows/stops.yml`, `check-assets.mjs` checks for the file.
   - `@caltrip/data`: `Agency`, `AGENCY_LABEL`, `reachOf(point, caltrain, others)` with the BART and VTA rule and "also BART" for shared sites.
   - The island loads `stops.json` with the gazetteer; "Use my location" follows the same rule.
6. **Specs and handoff** (this commit): `docs/screens.md` (Stations, Plan's query line), `docs/data.md` › Places, `tools/map/README.md`, `packages/data/README.md`.

## PR #102's findings: fixed or left

| finding | status | what and why |
| --- | --- | --- |
| **C1** "Plan from here" opens the wrong trip | **fixed** | `planPair` (#100). In the built app "stanford" → Plan from here opens Plan with `from` Palo Alto, and Plan to here opens "Trains to Palo Alto". |
| **M1** depots and yards as "Station"; few real stations | **fixed** | `railway` counts only when the name says Station or Transit Center; `NOT_A_STATION` gained facility, division, terminal, gateway, railroad, company, depot, Muni Metro East. All seven examples are gone. The spec gap (other agencies' rail stations) is what `stops.json` is for, once the workflow has run; Muni Metro is out of scope (below). |
| **M2** arenas cut, school tracks in | **fixed** | Stadium and arena kinds go to `min_zoom` 15 (Chase Center, SAP Center, Oakland Arena in; 12 → 25 stadiums). `NOT_AN_ARENA` drops tracks, diamonds, fields, courts, gyms, auditoriums, grandstands, complexes, tennis, volleyball, "high" and "college of". Cost: *Golden Gate Park Polo Field and Stadium* and *Amador Valley High School Stadium* are out too. |
| **M3** failed import cached forever | **fixed** | `loadQuery`, with a test. |
| **M4** locate loses focus, announces nothing | **fixed** | Checked with Playwright: focus stays on the button through "asking" (`aria-disabled="true"`, not `disabled`); the status element's text goes "Finding your location…" → "Nearest station to you: California Avenue, 0.9 mi."; refused gives the refusal copy in the same element. |
| **M5** failed chunk load blames the device | **fixed** | New `offline` copy. Offline click → "Places need a connection the first time. Try again when you’re back online, or type a station instead."; online again → result, no reload. |
| **m1** handoff's query table wrong for "sfo" | **left** | The table is in `docs/handoff/place-search.md`, which isn't in this package's paths and is deleted at the end of the pass. The right row: "sfo" → *San Francisco International Airport* (SFO is an `alt` name). |
| **m2** distant places get no warning | **fixed** | Place cards carry "A long way from the Caltrain line."; among equal matches a place within reach ranks above a far one ("mission district": Mission Bay before Mission Springs, test in `places.test.ts`). The threshold changed, see Deviations. |
| **m3** search re-runs on every render | **fixed** | `useMemo` on the query and loaded data for matching, reach and grouping; the stations list too. |
| **m4** dedupe order depends on locale | **fixed** | Code-unit comparison; a rebuild with `LC_ALL=sv_SE.UTF-8` is byte-identical. |
| **m5** Caltrain's own stations in the gazetteer | **fixed** | Dropped by name ("caltrain") or by being within 400 m of a station in `generated/caltrain.json`; the builder prints what it dropped. "diridon" is now one station result and no place card. |

`check-assets.mjs` holds the new rules: the three arenas present, no Caltrain station among places, no `station` kind that reads as a depot.

## Stubbed or deferred

- **`stops.json` is not committed. The owner must run the `stops` workflow once, after this PR merges** (Actions → stops → Run workflow; it needs the `TRANSIT_511_API_KEY` secret and opens a PR from `data/stops-refresh`). A workflow can only be dispatched from the default branch, so this PR can't run it first. Until it lands:
  - the site searches Caltrain alone: `/places/stops.json` answers 404 and the island treats that as "no other agencies" (one 404 line in the browser console on the first search);
  - the preview does **not** show BART or VTA lines, so the Done-when lines for "fremont", "oakland" and "north san jose" can't be checked there yet;
  - `check-assets.mjs` prints "stops.json not built yet" instead of failing, and the three real-data tests in `places.test.ts` skip (`describe.skipIf`). They run on the workflow's PR.
- **The BART and VTA screenshots use fixture feeds.** `stations-bart-vta-fixture-*` and `stations-far-fixture-*` were taken against a `stops.json` built by `build-stops.mjs` from the two invented zips in `tools/map/test/fixture-zip.mjs` (Fremont, Union City, Orchard, Karina, Tasman, Winchester). The stations and distances in them are illustrative, not 511's. That file was never committed.
- **Muni Metro** is out of scope. It would take: operator `SF` in `build-stops.mjs`'s `SOURCES` (one line each for the feed and the `msf` slug), a `muni` slug in `Agency`/`AGENCY_LABEL`, a line in `OTHER_AGENCIES` in `near.ts`, and a decision on stops: Muni's rail stops are on-street pairs, not stations, and several agencies' rail share stops. The 15 KB budget has room.

## Deviations from the spec

- **One "far" threshold: 5 miles, not 25.** The issue asks for the far note past `FAR_METRES` (25 mi, as it was) and also for "fremont" and "oakland" to show it. Their nearest Caltrain stations are 11.6 and 7.0 mi away, so no 25-mile limit could do both. `FAR_METRES` is now 5 mi, the issue's own threshold for listing BART and VTA, and drives the note, the ranking and the lines. The same change applies to "Use my location". Spec lines edited: `docs/screens.md` › Stations.
- **Grouped cards show a range** where places sharing stations differ in distance ("Palo Alto · 0.9–1.1 mi"), instead of one place's distance for all. "Oakland" and "Oakland Hills" give "7.0–12 mi".
- **A missing `stops.json` isn't an error.** The issue says "same failure handling" as the gazetteer; that would break all place search between this merge and the workflow's PR. HTTP errors count as "no stops"; a network failure still fails the load.
- **Small print about 511 is conditional**: it shows only when stops are loaded, so it never credits data that isn't there.
- **`planPair` lives in `lib/places.ts`** (my path), so `/plan/` pays for the whole shared chunk: +1.4 KB, not the function's ~0.2 KB. It fits the 3 KB allowance; if WP10 (#90) wants it back, moving `planPair` to its own module in `lib/` saves about 1.2 KB, but that is outside this package's paths.
- **New files outside the listed paths:** `tools/map/test/` (fixture zips and the builder's tests) and `apps/web/test/` (tests for #100, M3 and #101; the issue names that folder for the first). `tools/map/package.json` gained `stops`, `test` and a `check` that runs them.

## Known bugs and rough edges

- **Lone `?from=` on Plan shifts layout by 0.029** (`/plan/?from=gilroy`), identical to `main` with both ends given (`?from=gilroy&to=palo-alto`, 0.029). `/plan/` itself is 0.0005 on both. It is the pair changing after hydration, in WP10's file.
- A place that sits on an agency's own station (the gazetteer's *Berryessa/North San José Station*) gets that agency's line with itself at "< 0.1 mi". That is true, not wrong, but redundant; not worth a rule.
- VTA stop names are whatever 511 publishes. The builder only title-cases an all-capitals name; if the real names read badly ("… Station Platform 1"), tidy them in `build-stops.mjs`, not by hand in the file.
- First search fetches two files (27 KB and a few KB gzip) instead of one.

## Noticed outside scope

- **A 511 key is on this devbox**: `apps/web/.env` (gitignored, dated Oct 24) holds `TRANSIT_511_API_KEY`, although `CLAUDE.md` and this issue say no secret is on a box. `lib/gtfs.mjs` falls back to that file, so an early test of mine that passed no `--gtfs-*` flags made two real 511 requests (BA and SC) without my intending it. I never printed the key, deleted the two cached feeds, removed that test, and did not use the feeds for anything shipped. The owner may want to delete the file and rotate the key (note the 60/hour quota).
- `docs/roadmap/wp13-search-2.md` wasn't on `main` when work began (#107 added it, identical to the issue); the issue text was the brief.
- `docs/handoff/place-search.md`: the "sfo" row (m1).

## Verification

- `pnpm build && pnpm check` green in the committed state (no `stops.json`): data 98 passed and 3 skipped, web 125, kit 136, map assets and 6 builder tests; `astro check` 0 errors. `pnpm ds:build` not run: no kit change. `actionlint` over `.github/workflows/` is clean.
- **Script**, `pnpm --filter @caltrip/web size`, gzip first script in KB, `main` @ 94d1b37 vs this branch:

  | page | `main` | this branch | change |
  | --- | --- | --- | --- |
  | `/stations/` | 16.2 | 17.1 | +0.9 |
  | `/plan/` | 22.5 | 23.9 | +1.4 |

  Lazy, on first keystroke: the queries 1.8 KB (was 1.2), `places.json` 26.6 KB, `stops.json` a few KB (budget 15). No `dist/_astro/*.js` contains a place or stop name (checked "Chase Center", "Orchard", "Fremont Hospital").
- **CLS**, mobile viewport, 3 runs each, `main` vs branch (same numbers): `/stations/` 0.0000, `/plan/` 0.0005, `/plan/?from=gilroy&to=palo-alto` 0.0294. Lighthouse isn't run here; the preview's check will.
- **Browser** (built site under `astro preview`, Playwright with `@axe-core/playwright`, tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, reduced motion): `/stations/` with a Caltrain-only place ("stanford"), BART and VTA lines ("milpitas"), a far place ("santa cruz") and location found, at 390×844 and 1440×900, light and dark: **16 runs, 0 axe violations, 0 console errors, Archivo loaded on every one**. Screenshots: `docs/handoff/place-search-2/stations-<state>-<width>-<theme>.jpg`; the `-fixture-` ones use the invented feeds above.
- **Queries** (gazetteer as committed): "chase center", "sap center" → one card each, Caltrain stations 0.7 and 0.2 mi; "diridon" → the station, no place card; "stanford" → 3 cards for 5 places ("Stanford" and "Stanford University" share Palo Alto 0.9–1.1 mi, California Avenue, Menlo Park); "mission district" → Mission, then Mission Bay, then Mission Springs with the far note.
- **Offline**, Chromium, `context.setOffline`:
  - First keystroke offline → "Places need a connection the first time."; back online, the next keystroke returns places with no reload; "Use my location" offline → the offline copy, online → the result.
  - After one search and the worker's second keep pass, offline reload: a `no-store` fetch of `/places/places.json` and `/places/stops.json` returns 200 from the worker's cache, and "chase center" (never searched online) returns its card with no connection line.
- **Keyboard**, location: Enter on the button with geolocation allowed or refused keeps `document.activeElement` on the button throughout; the status element's text sequence is asserted above.
