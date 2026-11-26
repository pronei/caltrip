# Handoff — `new-map` thread (WP17, Map M3, #176)

Written in the PR that closes #176. `docs/map.md` carries the spec; this file is what the next threads (M4 #177, M5 #178, M6 #179) need on top of it.

## Shipped

- **Kit** (own commits, each with README and a `Map` preview card, checked under React 18 UMD; not republished): five `system-*` colours in `packages/ui/src/tokens/tokens.json` (the start values all pass 3:1 against `canvas` and `water` in both themes, so they are unchanged; table in `packages/ui/README.md`); `ConnectionMark` (+ `connectionMarkSvg`, `connectionArcs`, `SystemKey`), `TrainMark`, `MarkKey`, `SystemRow` in `packages/ui/src/components/`. Tests: `packages/ui/test/{tokens,marks,systemrow}.test.ts(x)`.
- **The map** (`apps/web/src/baymap/`): `camera.ts` (bounds, bands, framings, the snap, addresses), `systems.ts` (switches and storage), `server.ts` (the page network, `sideOf`, the preview lines; build time only), `network.ts` (GeoJSON for the lazy chunk), `style.ts`, `labels.ts`, `selection.ts`, `words.ts`, `chips.ts`, `timetable.ts` (one fetch of the slice per page), `sheets.tsx` (Bay and Area sheets, the picked train's card), `station.tsx` (the Station view, whole), `Preview.tsx`, `controller.ts` (the only `maplibre-gl` import), `chrome.ts`, `BayMapPage.astro`, `BayMap.module.css`; `apps/web/src/islands/BayMap.tsx`; `apps/web/src/pages/map/network.json.ts`. Unit tests beside each.
- **Pages**: `/map`, `/map/<station>`, `/map/<station>/platforms` now render `BayMapPage`. Links "See the 522 on the map" on Ride (`pages/ride/[train].astro`) and under the Now hero (`islands/SavedTripIsland.tsx`). The service worker keeps `/map/network.json` network-first.
- **Browser tests**: `apps/web/e2e/live.ts`, `map-chrome.spec.ts` (extended), `map-free.spec.ts` (20 tests). CI's `e2e` job builds with `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test`.
- **Retired**: `apps/web/src/map/{controller,tiers,collision,style,chrome,describe,motion}.ts`, `style.test.ts`, `sheets.tsx`, `LinePreview.tsx`, `MapPage.astro`, `LiveMap.module.css`, `apps/web/src/islands/LiveMap.tsx`; `map.test.ts` keeps the corridor, connections, easing and animator tests.

## Start constants, final values

| constant | where | value |
| --- | --- | --- |
| `BOUNDS` | `baymap/camera.ts` | lon −123.1…−121.2, lat 36.9…38.3 (the centre is held inside) |
| `ZOOM` | `baymap/camera.ts` | 8 to 15 |
| `BAND` | `baymap/camera.ts` | far under 10.6; middle 10.6 to 12.5; near over 12.5 |
| `SNAP` | `baymap/camera.ts` | zoom ≥ 12.5 and a Caltrain station within 600 m |
| `PHONE_BEARING` | `baymap/camera.ts` | −40° (an upright phone: under 900px wide and taller than wide) |
| `WIDE` | `baymap/camera.ts` | 900px |
| `AREA_METRES`, `AREA_MIN_ZOOM` | `baymap/camera.ts` | 1500 m round the station; never wider than zoom 13 |
| `BESIDE_METRES`, `SAMPLE_METRES` | `baymap/server.ts` | a line within 150 m of Caltrain's is nudged; a vote every 25 m |
| `MAX_PREVIEW_POINTS` | `baymap/server.ts` | 60 points per line |
| `AGEING_SECONDS` | `baymap/chips.ts` | 90 s |
| shortcut tolerance | `baymap/camera.ts` › `shortcutAt` | centre within 2% of the viewport, zoom 0.15, bearing 3° |
| line widths and offsets | `baymap/style.ts` | other systems 3px (ferries dashed 2-2) on a 5px canvas casing; solo 4px on a 6.5px dark casing, `offset × 5`px; near band `side × 4`px; Caltrain 3.5→5.5px on a 6→9px `surface` casing |
| glide | `baymap/controller.ts` | trains 2 s; camera `max(brakeZoom, brake(px))` |

## Stubbed or deferred

- **Other systems' trains and their rows' counts**, and the Area sheet's live departures per connecting system: M4 (#177). The rows say "Trains appear when live data is connected" / "Departures appear when live data is connected"; `AreaSheet` has a `live` slot; the style has `slot-vehicles` on top for the train layers; `BayMapController.map` is exposed for them; `readPick` already accepts `<system>:<id>` and `resolvePick` calls such a pick missing until M4 resolves it.
- **The marks' motion** (one ring on a report, a halo that widens with age, the tail): M4. The DOM dot's state is drawn still (`chips.ts` › `markState`), so the key is already honest.
- **Traffic**: M6 (#179) adds its layers before `slot-traffic` and its switch to the sheet.
- **The Station view**: `baymap/station.tsx` is the old Station tier moved whole; M5 (#178) rebuilds it.
- **The side pane's final look**: `docs/design/map-pane-brief.md` had no answer on #176 when the sheet was built, so the pane follows the mockup (`docs/design/map-rework/shots/01`, `05`, `06`). When Claude Design answers, it needs exporting to `docs/design/` (`docs/design/README.md`) before a devbox thread can build to it.

## Deviations from the spec

- **Bounds** (plan: `maxBounds: BOUNDS`): MapLibre's `maxBounds` holds the whole viewport inside the box, which forces a 1440px window to zoom ≥ 9.06 and recentres the Line framing (zoom 8.99), putting Gilroy under the sheet. The map holds the *centre* in the box instead, through `transformConstrain` (`camera.ts` › `constrain`). Zoomed right out on a wide screen, land beyond the tiles shows as plain `canvas`.
- **A snapped map moved within range** of its station stays where the rider put it (no pull back); only a different station in range re-snaps, and leaving the range releases.
- **The Area sheet has the system chips from 900px**: without them a desktop rider couldn't switch a system while snapped (found by the chrome test). On a phone the chip row over the map does it.
- **Without script the switches and chips are hidden**: they need script to do anything; the preview shows the systems that are on at first.
- **`MarkKey` renders a `<ul>`, not a `<dl>`**: most items have no detail line, and a `dt` without a `dd` says less than a list item.
- **The keys are titled "Train key" and "Station key"** (plan: "Trains", "Stations"), so they don't share names with the "Caltrain trains now" list and the "Stations" list beside them.
- **Train marks on the map are rendered by the island**, not by the controller as markers: the island owns the buttons (dot + TrainChip, `onClick` picks), the controller only places them each frame (`setTrains(trains)`; no `onPickTrain` option). They are `tabindex="-1"` in an `aria-hidden` layer; the sheet's list is the keyboard route. Northbound chips sit left of their dot, southbound right.
- **The dot's colour is the service** (mockups `01`, `06`), its shape the state; the kit's `TrainMark` in the key is `ink`. The picked train's ring is `ink`, not `signal` (the brief: `signal` never means picked); its chip carries the Signal pulse.
- **Bus corridors** come from the existing per-station files filtered to `kind: "bus"`; the network draws light rail and regional rail. They are `ink-3`, dashed, not the old map-only bus orange (which sat too close to Muni's ochre).
- **The sheet tests** are `sheets.test.ts` and `preview.test.ts` with `createElement` and jsdom, not `.tsx`: the app's Vitest config only includes `*.test.ts`, and the config is outside this package's paths.
- **The Area's bus cards are headed "Connections within 350 m"**: they include rail cards (BART at Millbrae).

## Known bugs and rough edges

- A train's chip can cover a station's name in a busy stretch (#187).
- The shortcut control hides the kit SegmentedControl's thumb with an attribute selector on the kit's CSS-module class when nothing is selected (#186).
- Timetable-only trains are hollow (per the spec), so on a phone zoomed out a Local's grey ring can look like a station mark beside it. With 511's positions live, trains are solid.
- An Area page's first-paint preview frames 1.5 km round the station; on a phone the map's Area framing is held at zoom 13 or closer, which shows a little less, so the map lands slightly tighter than the preview.
- The network file names some stations as the feed does ("Sfo" for BART's SFO station).

## Noticed outside scope

- #162 and #165 are about the kit's LineStrip on Now, which the new map doesn't replace; this PR leaves them open.
- #186 (kit SegmentedControl), #187 (chips over names, for M4).

## Screenshots

`docs/handoff/new-map/`: `pnpm qa:browser --routes /map/,/map/palo-alto/,/map/palo-alto/platforms/ --at 2026-12-01T17:57:00-08:00` on a devbox build (production tiles), `<route>-<width>-<theme>.png` at 390×844 and 1440×900, light and dark, axe (WCAG 2.2 A/AA) clean, Archivo loaded; `report.json` beside them.
