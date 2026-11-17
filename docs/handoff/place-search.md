# Handoff: `place-search` thread (WP8, #88)

## Shipped

- **Gazetteer builder:** `tools/map/build-places.mjs` (`pnpm --filter @caltrip/map-tools places`) writes `apps/web/public/places/places.json`, which is committed and not run in `pnpm build`.
  - **Entries:** 1,489 places, 141 KB raw, **26.6 KB gzip** against a 150 KB budget. By kind: town 345, neighbourhood 334, park 290, zip 182, museum 72, hospital 65, attraction 47, university 43, shopping 22, venue 20, city 19, station 18, airport 16, stadium 12, college 4.
  - **Sources:** OpenStreetMap through the Protomaps basemap, **build 20261116**, read at z14 from the cached raw z7–14 extract (ODbL), and the US Census **2025** ZCTA Gazetteer (public domain).
  - **Check:** `tools/map/check-assets.mjs` holds the budget, the corridor box, the fields, five-digit ZIPs and the sort order, with no network.
  - **Docs:** `tools/map/README.md` › Places, and Sources and licences.
- **Data:** `packages/data/src/places/` (`types.ts`, `match.ts`, `near.ts`), exported from `@caltrip/data`.
  - `matchPlaces` folds case, accents and apostrophes. It ranks exact, then prefix, then word start, then substring, then every word somewhere. `alt` names count, and a five-digit query matches ZIPs only. Filler words ("district", "CA", …) get a second pass half a tier lower.
  - `nearestStops` returns haversine metres and an eight-wind compass point. Equal distances keep input order.
  - Tests: `packages/data/test/places.test.ts`, against the committed gazetteer and the GTFS stations with service.
- **Screen:** `apps/web/src/islands/StationSearchIsland.tsx` (+ CSS), `apps/web/src/lib/places.ts` and `apps/web/src/pages/stations/index.astro`. The page now passes `lat`, `lon` and `served`.
  - Places cards, "Use my location", the counts, the empty state, the offline line and the small print follow docs/screens.md › Station.
  - The gazetteer **and** the matcher load on the first keystroke (or `?q=`), through `import("@caltrip/data")` and `fetch`.
- **Header:** `SiteHeader.astro` search link `aria-label="Search stations and places"`.

Script, `pnpm --filter @caltrip/web size`, KB gzip:

| page | `main` @ f2b68ce | this branch |
| --- | --- | --- |
| `/stations/` first script | 14.2 | **16.2** (+2.0) |
| lazy on first keystroke | – | 1.2 (queries) + 27 (`places.json`, fetched) |

No other page changes. `places.json` is in no bundle: no `dist/_astro/*.js` contains a gazetteer name.

CLS on `/stations/`, Lighthouse mobile profile, 3 runs: `main` (production) 0.000, this branch (local build) 0.000. LCP was 0.92 s and 0.91 s.

## Stubbed or deferred

- **"Plan from here" / "Plan to here"** link to `/plan?from=<id>` / `?to=<id>` as the issue specifies. Plan only reads the query when both ends are present, so a lone end opens the default pair. Fix is in Plan's paths: #100.
- **Offline:** the service worker doesn't keep `/places/places.json`. Keeping it means editing `sw.js.ts`, which the issue ruled out, so it's #101. Until then, offline place search shows station matches and "Places need a connection the first time." The browser's HTTP cache may still serve it.
- **BART and VTA stops** would need:
  1. their stops in `@caltrip/data`, parsed from 511 operators `BA` and `SC`, with `agency` set;
  2. a stops list per agency handed to the island (about 50 BART and 60 VTA light-rail stations; props or a small JSON);
  3. `nearestStops` called per agency, or once on the merged list with an agency badge on each result. The function needs no change.
  4. Their station pages don't exist, so links would go to the map, or nowhere until they do.

## Deviations from the spec

- **`city`** is the nearest OSM town or city of 5,000 people or more, not a true containing municipality. OSM has no polygons in this extract. It shows as "near Palo Alto", so it never claims a boundary. Example: Palo Alto Airport is "near East Palo Alto".
- **Nearest stations exclude Stanford.** It's event-only and has no trains in the current feed. It still shows in the station list.
- **Filler words.** "mission district" didn't match OSM's "Mission". The matcher also tries the query without filler words, ranked half a tier lower.
- **Far away.** "Use my location" more than 25 mi from the nearest station adds "You're a long way from the Caltrain line." It still lists the three stations.
- **Plain button.** "Use my location" is a plain `<button>` styled like the kit's secondary Button. The kit Button cost 0.4 KB gzip on the first script. No kit change.

## Known bugs and rough edges

- Places outside the reach of Caltrain (Santa Cruz, Oakland, Fremont) are in the box, so they match and show stations 10–25 mi away. That is honest, but BART and VTA are the real answer.
- Five results can be crowded out by small places that share a prefix ("Mission Springs" before "Mission Bay"), because towns rank above neighbourhoods.

## Noticed outside scope

- `docs/roadmap/wp8-search.md`, the brief #88 links to, doesn't exist on `main`. The issue text was used as the brief.
- #100 (Plan, lone `from`/`to`), #101 (service worker keeps `places.json`).

## Verification

- `pnpm build && pnpm check`: green. Data tests 83 passed, web 114, kit 133. The map asset check prints `1489 places 26.6 KB gzip`.
- **Browser setup:** built site (`pnpm --filter @caltrip/web preview`), driven by Playwright (playwright-core 1.65, Chromium) with `@axe-core/playwright`, tags wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa. Both were installed in a scratch folder outside the repo. Reduced motion.
- **Screenshots and axe:** `/stations/` empty, with place results ("stanford") and with location refused, at 390×844 and 1440×900, light and dark. 12 runs: 0 axe violations, 0 console errors, Archivo loaded on every one. Screenshots: `docs/handoff/place-search/stations-<state>-<width>-<theme>.jpg`.
- **Queries:**

  | query | top result | nearest stations |
  | --- | --- | --- |
  | "stanford" | Stanford | Palo Alto 1.1 mi |
  | "stanford" | Stanford University | Palo Alto 0.9 mi, California Avenue 1.6 mi |
  | "94301" | ZIP 94301 | Palo Alto 0.8 mi |
  | "sfo" | SFO | Millbrae 1.6 mi, San Bruno 1.6 mi |
  | "mission district" | Mission | 22nd Street 1.5 mi |
  | "levi's stadium" | Levi’s Stadium | Lawrence 2.7 mi |
  | "gilroy" | Gilroy station and Gilroy (city) | Gilroy 0.2 mi |
  | "123 Main St" | none | none: the empty state with the street-address line |

- **Location granted** (37.4419, −122.143): California Avenue 0.9 mi, Palo Alto 1.2 mi, Menlo Park 2.3 mi. `localStorage` holds no position.
- **Other paths:**
  - `places.json` blocked: station matches still work, plus the connection line.
  - No script: 31 station links and the GET form; "Use my location" hidden.
  - "gilroy" + Enter opens `/stations/gilroy`.
