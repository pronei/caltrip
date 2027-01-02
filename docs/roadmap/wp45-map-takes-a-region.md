# WP45 The map takes a region: Sacramento's lines and stations

Labels: `map`, `screen`, `a11y`, `perf`. Branch: `thread/map-takes-a-region` from `main`. Agent: Claude Opus 5.6 at extra high (owner, 2027-01-02); this is the largest rework of a working screen in the set. Issue: #311.

You are one thread making the map read a region, and work in a region with no main railway, so that `/sac/map/` draws Sacramento's lines, stations and key through the Bay's map. Trains come in WP46. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › The map in a region, A region as a setting, Anti-goals and Approaches, and [`docs/map.md`](../map.md) with [`docs/map/`](../map/).

**Depends on:** WP44 merged (Sacramento's dev archive); WP41 merged (the pane's scheduled departures); **WP25 (#232) and WP27 (#247) merged**, since both edit `islands/BayMap.tsx`. WP46 starts after you.

**Know before you start:**

- `islands/BayMap.tsx` (1,255 lines) and `baymap/controller.ts` (1,091) name Caltrain, its trains or its timetable about 240 times. The camera, the style and the drawing layers (`baymap/{camera,style,network,trainLayers}.ts`) already take a network as data.
- An empty Caltrain station list crashes the map: `nearest()` reads `stations[0].id` (`BayMap.tsx`), and `snapTarget`, `stationOnScreen` and `stationNear` read Caltrain's stations only.
- Single values to move onto the region: `BOUNDS`, `RING` and `PHONE_BEARING` (`camera.ts`; `RING` also in `server.ts`), `BAY_LAT` (`labels.ts`), `HOME_STATION`, the tiles address and the three data addresses (`BayMapPage.astro`), `/map/connections/<station>.json` (`controller.ts`), and the `/map` prefix in `shortcutPath`/`parsePath`, `FindIt.tsx` and `paneUrl.ts`.
- `PageNetwork` (`baymap/server.ts`) is generic except `side` and `interchanges`, which are relative to Caltrain.
- Storage: `caltrip.mapSystems`, `caltrip.mapLines`, `caltrip.mapPane` list systems or lines; `load` ignores unknown ids.
- WP25's card for a station that isn't Caltrain's reads only the live service's `stop/<id>` view, which Sacramento doesn't have.
- The guard is the Bay's own tests: about 730 unit tests under `baymap/` and 16 `map-*` Playwright specs.

## What to build

1. **Geography, addresses and storage from the region,** in the page, the island and the controller.
2. **The map without a main railway:** no corridor, Area or platform views, no snap to a station list that isn't there, no default read from the first Caltrain station, and none of the words that name Caltrain or the Bay where the region isn't the Bay.
3. **Systems, key and colours from the region:** Sacramento's key shows SacRT with its two lines, each with its name and the feed's colour.
4. **`/sac/map/`:** the page, its network file under `/sac/map/`, the region's archive (the dev archive where `PMTILES_URL` is unset), the whole-region shortcut named "Sacramento".
5. **A station's card:** a tap on a Sacramento station opens the card the Bay's map opens for a station that isn't Caltrain's, with the scheduled departures part from the pane.
6. **What Sacramento's map doesn't have:** no traffic switch; no control leading to the Lines view until WP47.
7. **If the owner says so on the issue:** list Sacramento (one value), and say in the PR that the Bay's pages gain the label and the switch with it.
8. **`qa:browser`, docs, pictures, `pnpm verify`.**

## Rules that hold

- One map. No Sacramento-only island or controller; no test of a region's id; no new `system === "caltrain"` test. The map asks what the region has.
- The Bay's map is unchanged for a rider: its tests pass with their expectations untouched (a test may be handed the region, nothing more), and its pictures match before and after.
- `/map/` and `/sac/map/` under 90 KB gzip first script; MapLibre still loads by `import()`; no region's data in a script.
- Saved choices on the Bay's map survive: the Bay keeps today's storage keys.
- `/sac/map/` has no site header or footer, as `/map/` has none, and works offline as `/map/` does.
- Colour never names a line or system alone; targets 44px; every animation has its reduced-motion twin.

## You own

- `apps/web/src/baymap/**` except `lines/`; `islands/BayMap.tsx`; `apps/web/src/map/**`; `pages/map/index.astro`, `pages/map/network.json.ts` and their Sacramento addresses
- `apps/web/e2e/map-region.spec.ts` (new); the map's lines of `scripts/qa-browser.mjs`
- `docs/map.md`, `docs/map/{station,systems,sheet}.md`, `docs/handoff/map-takes-a-region.md`, your row in `docs/roadmap.md`

Not yours: `baymap/lines/**` and `pages/map/lines.astro` (WP47); moving trains (WP46); `services/live/**`; the kit.

## Done when

- [ ] `pnpm verify` green; `pnpm qa:browser --routes /map/,/sac/map/` green at both sizes in both themes.
- [ ] `/sac/map/` draws 2 lines and 55 stations inside Sacramento's bounds, with its key, and a station's card with departures.
- [ ] A unit test builds the map's model for a region with no main railway and an empty station list without an error.
- [ ] Every `map-*` spec passes untouched in what it expects; before-and-after pictures of `/map/` in the PR.
- [ ] `e2e/map-region.spec.ts` at both sizes: framing, the key, a station's card, the keyboard, reduced motion, offline.
- [ ] Axe clean on `/sac/map/`, both themes.
- [ ] Script size for both map routes in the PR.
- [ ] A search of `baymap/` and `BayMap.tsx` finds no test of a region's id and no more `"caltrain"` comparisons than before; the counts are in the PR.
- [ ] Checked on the PR's Pages preview on a phone. The preview has no WebGL in the shared Browser; use a real device.

PR titled "Map: the map takes a region, and Sacramento's lines and stations".
