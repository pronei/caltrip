# Handoff — `map-whole` thread (WP2, #68)

Written in PR #79. `docs/map.md` carries the spec; this file is what the next thread needs on top of it.

## Shipped

- **Kit** (`packages/ui/src/components/PlatformPlan/**`, `packages/ui/src/components/Sheet/**`): PlatformPlan `trackLabels`, per-train `direction`, `closedTracks`; Sheet `persistent` (labelled region, no Close, Escape ignored, focus never moved; the map only), `subtitle`, `onHeightChange` (the handle becomes a button), `side="auto"` (bottom sheet below 900px, side panel from 900px), and a peek height from `--ct-sheet-peek`. READMEs and preview cards updated; both cards checked under React 18 UMD. Not republished (WP6).
- **Stub swap**: `apps/web/src/map/stubs/` is gone; the map uses `@caltrip/ui` throughout.
- **Real data**: `apps/web/src/map/server.ts` (build time, imports `@caltrip/data/caltrain`), `timetable.ts` (positions and boards over the package's `createSchedule`, with the real-time layer applied), `corridor.ts` (stations + measured line, passed to everything that places things on the line), `model.ts` (the map's types on top of the package's), `connections.ts`, `plans.ts`, `apps/web/src/pages/map/timetable.json.ts`. The five stand-ins in `apps/web/src/map/data/` are deleted; `corridor.json` is now only the drawn line and each station's place on it.
- **Tiers**: Line (#24), Area (#25, `tools/map/lib/area.mjs` and the rewritten `apps/web/public/map/connections/*.json`), Station (#26, the Diridon plan).
- **Dev tiles (#57)**: `apps/web/src/map/tiles.ts` (`WholeFileSource`), the controller's basemap-error note.
- **Production tiles**: `.github/workflows/tiles.yml`, `tools/map/r2-cors.json`, `tools/map/README.md` › Production tiles on R2. Run once from this branch; see the PR for the run.
- **Tests**: `apps/web/src/map/timetable.test.ts` (5:57 PM positions, 153 boarding, 154's delay, an empty slice, the Diridon and San Francisco boards), `tiles.test.ts` (the fixture read whole, the 404 path), `map.test.ts` (corridor from the package, connection cards), `style.test.ts` (dashed corridors, named stations). `tools/map/check-assets.mjs` now checks the stations against `@caltrip/data` and the Area GeoJSON's corridors.

## Stubbed or deferred

- **Real-time layer**: still the fixture scenario's (`@caltrip/data/fixtures` `realtime`), passed through `/map/timetable.json`. WP4 swaps `timetableFeed()` (`apps/web/src/map/timetable.ts`) for the browser client's `subscribe("vehicles")`; the island only needs `subscribe(cb(vehicles, at))`. The LiveDot age is the fixture's 8 s plus the clock, so it goes stale; WP4 makes it real.
- **Connections** stay tools/map output (`connections.json`, the per-station GeoJSON) until `@caltrip/data` covers the regional operators. Rebuilding them needs `TRANSIT_511_API_KEY`; this thread had none, so the committed GeoJSON was rewritten from itself through `lib/area.mjs` (what `build-connections.mjs` now does), and `build-corridor.mjs` / `build-connections.mjs` were changed but not re-run (no key on the box).
- **`PMTILES_URL`** is the owner's step: set it in the Pages project (Production and Preview) to `${R2_PUBLIC_URL}/caltrain-corridor.pmtiles`. Until then previews and production use the dev fixture (which now loads on Pages).

## Deviations from the spec

- **Canvas comparison**: this session couldn't open the canvas (the shared browser isn't signed in to claude.ai). The tiers follow the boards as #24, #25 and #26 describe them.
- **Area bus corridors at San Jose Diridon**: #25 describes one corridor "22/522/500". The rule here (a route joins a busier one it runs along for 60% of its length near the station) gives two: "Rapid 500 · 68" and "22 · Rapid 522". A general rule beats a hand-picked one for 30 stations; tune `SHARED_SHARE` in `tools/map/lib/area.mjs` if the owner prefers one line.
- **BART at Millbrae** is dashed: it runs beside the Caltrain line there, which is what the shared-track rule measures.
- **"Live · 8 s ago"** (#24) is the fixture layer's age, growing with the clock, so it becomes "Stale" after 90 s rather than claiming freshness it doesn't have.
- **Kit Sheet `side="auto"`** uses a 900px breakpoint inside the kit (the app's wide layout starts at 900px); there is no breakpoint token.

## Known bugs and rough edges

- **Script budget (D2)**: `/` grows 5.7 KB gzip because the kit's barrel chunk now carries the map's kit components to every page. One line in `packages/ui/package.json` fixes it (#77); the owner was asked on #68 whether it belongs in this PR.
- **Compass glyph**: the kit's needle is the navigation-arrow icon #24 objects to (#78, kit).
- **Line tier names**: at phone zoom some Express names (22nd Street, Millbrae, Hillsdale, Sunnyvale) lose to their neighbours or to a chip; names show where they fit, as the spec says.
- `docs/kit.md` › Map/Overlays don't list the new PlatformPlan and Sheet props; the components' READMEs do (outside this package's paths; WP3's fold-back).

## Noticed outside scope

- #77 (kit `sideEffects`), #78 (Compass needle).
