# WP8 Place search: any place typed maps to its nearest stations

Labels: `screen`, `kit`, `data`, `enhancement`. Branch: `thread/place-search` from `main`. Agent: any.

Today the header's search icon opens `/stations`, which filters the 31 station names by substring (`apps/web/src/islands/StationSearchIsland.tsx`). Typing "Stanford", "94301" or "SFO" finds nothing. After this package, anything a rider types that names a place on the corridor answers with the nearest Caltrain stations and how far they are. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/screens.md` › Stations, `tools/map/README.md` and `packages/ui/src/components/Search/README.md`.

**Depends on:** PR #97 (WP5) merged. Rebase on `main` before the PR; other threads are working in `apps/web`.

## Since WP5 (PR #97)

- **Start after PR #97 is merged.** It moves the app's islands to Preact compat (the kit still builds and tests on React 18 and 19), so check island behaviour in the built app, not only in kit tests.
- **Script:** `pnpm check` now fails any page over 70 KB gzip (`script-size --max 70`). Pages sit at 14–28 KB (`/map` 43); keep each page you touch within 3 KB of its size on `main` and put the before/after table in the PR.
- **Layout shift:** Lighthouse CI fails a preview on CLS over 0.05, and #95 records pages already over it. Anything that appears or changes size after hydration reserves its space first; your pages' CLS must not rise, and say the numbers in the PR.
- **Motion:** use the grammar that landed with #92 (Arrive, Depart, Glide, Roll, Signal, Carry; `packages/ui/src/components/motion.css`, `docs/handoff/motion.md`). Figures never fade.

## Decisions already made (owner defaults; change them in a comment on this issue before you start)

- **Places come from a static gazetteer built at tool time**, committed like `corridor.json`. No online geocoder: nothing the rider types leaves the site, it works offline, and there is no key. The cost: street addresses ("123 Main St") are not resolved. Say so in the empty state; don't fake it.
- **"Nearest" is straight-line distance** (haversine) from the place to each station's `lat`/`lon` in `@caltrip/data`. Show the nearest three with the distance in miles, labelled "straight-line". No walking or driving times: that needs a router.
- **Caltrain stations only for now.** BART and VTA stops come next, so the nearest-station query takes a list of stops that carry an `agency`, and nothing in it assumes one agency.

## You own

- `tools/map/build-places.mjs` (new), `tools/map/README.md`, `tools/map/check-assets.mjs`, `tools/map/package.json`
- `apps/web/public/places/**` (the built gazetteer)
- `packages/data/src/places/**` (new: types, `nearestStops`, the matcher), `packages/data/src/index.ts` exports, `packages/data/test/places.test.ts`, `packages/data/README.md`
- `apps/web/src/islands/StationSearchIsland.tsx` and its CSS, `apps/web/src/pages/stations/index.astro`, `apps/web/src/lib/places.ts` (new)
- `apps/web/src/components/SiteHeader.astro`: the search link's label only
- `packages/ui/src/components/Search/**` only if a prop is missing (its own commit, README and `preview.html` updated)
- `docs/screens.md` › Stations, `docs/data.md` (a Places section), `docs/handoff/place-search.md`

## Milestones (one commit each, one PR at the end)

1. **Gazetteer builder.** `pnpm --filter @caltrip/map-tools places` writes `apps/web/public/places/places.json` for the corridor box the tiles use (lon −122.60…−121.45, lat 36.95…37.85). Sources, all free to redistribute, each named in the README with its licence:
   - OpenStreetMap names (ODbL; the site already credits OSM): cities, towns, neighbourhoods, and named points of interest riders actually ask for (universities and campuses, hospitals, airports, stadiums and arenas, museums, large parks, shopping centres, other agencies' rail stations). Take them from the `places` and `pois` layers of the raw Protomaps extract `build-tiles.mjs` already downloads and caches, before it is cut down.
   - ZIP codes: the US Census ZCTA gazetteer centroids (public domain).
   Each entry: `name`, `kind`, `lat`, `lon`, optional `alt` names ("SFO", "SJC", "Stanford"), optional `city` to tell duplicates apart. Sort and round so rebuilds are stable. Budget: at most 150 KB gzip, checked by `check-assets.mjs` (no network in `pnpm check`). Not run in `pnpm build`; the output is committed.
2. **Data.** `packages/data/src/places`: `matchPlaces(query, places, limit)` (case and accent folded; prefix matches before substring; a 5-digit query matches ZIPs only; `alt` names count) and `nearestStops(point, stops, n)` returning stop, metres and compass direction. Vitest: Stanford University → Palo Alto first, then California Ave; SFO → Millbrae or San Bruno (assert whichever the coordinates give, and say which in the test name); 95020 → Gilroy; a place outside the box → no match; ties are stable.
3. **Stations search.** In `StationSearchIsland`:
   - Station-name matches stay first, as now. Under them, "Places" lists up to five matched places; each shows its kind and city, and its nearest three stations as links with the distance ("Palo Alto · 1.1 mi") and "Plan from here" / "Plan to here" links (`/plan?from=<id>` and `?to=<id>`).
   - A **"Use my location"** button (a real `<button>`, 44px): asks for geolocation only on click, lists the nearest three stations, never stores or sends the position, and has copy for refused, unavailable and timed out.
   - The gazetteer is fetched on the first keystroke (or on load when `?q=` is present), never bundled. Offline or failed: station matches still work and one line says places need a connection the first time. Add `/places/places.json` to what the service worker keeps once fetched only if `sw.js.ts` is untouched by it; otherwise leave it and note it in the handoff.
   - Results are announced through the existing `aria-live` count ("2 stations, 3 places"). Enter with exactly one station result still goes to it.
   - Nothing matches: "No station or place matches “…”. Street addresses aren't searchable yet; try a city, neighbourhood, ZIP code or landmark."
   - A line of Provenance-style small print under place results: "Places from OpenStreetMap and US Census ZIP areas. Distances are straight-line."
   - Without script the page is the station list and the `?q=` GET form, as now.
4. **Header and copy.** The header link's `aria-label` becomes "Search stations and places"; the field's label and placeholder on Stations match ("Station, city, ZIP or landmark").
5. **Specs and handoff.**

## Done when

- [ ] "stanford", "94301", "sfo", "mission district", "levi's stadium" and "gilroy" each return sensible nearest stations on the preview URL; a street address returns the honest empty state.
- [ ] `/stations/` first script within 3 KB of `main` and CLS not higher (table in the PR); the gazetteer is not in any bundle.
- [ ] No agency logo or wordmark; distances and times are not invented (no travel times at all).
- [ ] `pnpm build && pnpm check` green, including the new asset check and data tests; `pnpm ds:build` if the kit changed.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of `/stations/` empty, with place results, and with location refused, at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] `docs/handoff/place-search.md` from the template, with the gazetteer's entry count, size and source dates, and what BART/VTA stops would need.

PR titled "search: places map to their nearest stations", closing this issue.
