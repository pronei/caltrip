# Live map

A free map of the Bay with Caltrain at its centre: drag, pinch, wheel and turn; never tilt. This file holds what every map task needs. Load the part you are changing:

| file | what it specifies |
| --- | --- |
| [`map/systems.md`](map/systems.md) | what shows at each zoom, stations by rank, the systems, their switches and colours, the Key, line switches, traffic |
| [`map/trains.md`](map/trains.md) | every system's trains and marks, Caltrain's chips, picking a train, a train's card and how it has run |
| [`map/sheet.md`](map/sheet.md) | the pane and phone sheet: Bay, Area, system cards, peek, putting it away |
| [`map/station.md`](map/station.md) | the Station view: a train at the platform |
| [`map/lines.md`](map/lines.md) | the Lines diagram, its picks, strip, tabs and names |

Code: `apps/web/src/baymap/` and `apps/web/src/islands/BayMap.tsx`; helpers other pages share are in `apps/web/src/map/`. The look is `docs/design/map-pane/` and `docs/design/lines-view/`; where they differ from these files, these files win.

## Pages and shortcuts

| shortcut | frames | address |
| --- | --- | --- |
| Lines | the six systems as one diagram; no basemap, no MapLibre | `/map/lines/` |
| Bay (default) | the ring of the Bay, fitted to the systems switched on | `/map/` (`/map/#line`, a retired view, drops its hash) |
| Area | one Caltrain station and about 1.5 km round it, at the map's bearing | `/map/<station>/` |
| Station | the station's schematic (kit PlatformPlan); no basemap | `/map/<station>/platforms/` |

62 static pages: `/map/`, `/map/lines/`, and an Area and a Station page for each of 30 stations. Data files: `/map/timetable.json`, `/map/network.json`, `/map/diagram.json`.

- **A shortcut is a framing only.** What is drawn follows the zoom, never which shortcut was pressed. Lines is the one that leaves the map.
- **The control** is a SegmentedControl of plain links in the table's order, 320 × 44, centred on the visible map. It marks Bay while the camera follows it, and otherwise a shortcut only while the camera sits at its framing (`shortcutAt`: centre within 2% of the viewport, zoom within 0.15, bearing within 3°). Once the rider moves the map none is marked (`active: -1`).
- **Addresses:** a plain click moves the camera in place and uses `history.replaceState`, so Back leaves the map; a modified click, or no script, follows the link. Links to `/map/...` in the sheet work the same way.
- **Area and Station** go to the snapped station, else the picked Caltrain train's next station or the one it is at (`selection.ts` › `stationOfPick`), else the one nearest the centre. With neither of the first two and no Caltrain station in the visible map they are dimmed (kit `disabled` link, still in the tab order) and described by "No Caltrain station near the middle of the map", shown on hover, press or `:focus-visible`. Bay and Lines always go.
- **From Lines**, Area and Station go to the station nearest the middle of the map once it has loaded, else the page's own station, else `HOME_STATION`. While Lines shows, a system gets no "Off screen" or "Show it".

### Camera (`baymap/camera.ts`)

- Zoom 8 to 15. The camera's centre, not its viewport, is held in the Bay box: lon −123.1…−121.2, lat 36.9…38.3 (the tiles' box), through `transformConstrain`.
- An upright phone (under 900px wide and taller than wide) starts turned −30°; everything else starts north-up. Area keeps the map's bearing, but a page opened on an Area starts north-up, phones too.
- **The snap:** when a rider's move ends at zoom 12.5 or closer with a Caltrain station within 600 m of the centre, the map eases to its Area framing (at least zoom 13), the sheet, address (keeping `?train`) and title become the station's, and its bus corridors are drawn. Leaving the range releases it. Moving within the range doesn't pull the map back. Only Caltrain stations snap. A tap on a Caltrain station's mark goes to its Area.

### Bay, the ring of the Bay

- `RING`: lon −122.52…−121.85, lat 37.30…37.86. Gilroy, Antioch, Pittsburg and Richmond are outside every Bay framing.
- Each system's extent inside the ring is worked out at build time (`server.ts` › `ringExtents`), so the first-paint preview and the map frame the same points. Bay fits the systems that are on (`bayFraming`); with none on, the whole ring.
- Switching a system re-frames with a Glide only while the camera follows Bay. Once the rider has moved the map, switches leave the camera alone, and a system switched on with none of its lines in view gets "Off screen" and "Show it" on its card (Bay pane only), which fits it at the current bearing. A system with no extent points in the ring never gets the button.

### Controls over the map

- The header: back to Caltrip, the `h1` "Live map", the live label ([`map/systems.md`](map/systems.md) › The live label), and on a phone one Systems button that opens the sheet to half at On the map.
- Top right: the pane's button (from 900px), Compass (returns to the starting bearing), "Show where I am" (asks only on a tap, centres at zoom 13, stores nothing), and zoom buttons in `<nav aria-label="Map zoom">`.
- ScaleBar and "© OpenStreetMap contributors"; the shortcuts bottom centre.
- No control covers another, at any size or sheet height (`e2e/map-chrome.spec.ts`). Site header, tab bar and footer aren't drawn on map pages.
- **Keyboard:** the canvas takes focus and MapLibre's handler moves, zooms and turns it. Every gesture has a button (WCAG 2.5.7). Trains on the map are pointer-only duplicates inside an `aria-hidden` layer; the sheet's lists and the Lines strip are the keyboard's way to them.

## First paint, and without the map

The server renders the whole page: the sheet with its lists and links, and `Preview.tsx`, an SVG of the default systems' lines in the Bay framing's projection, so the map fades in over lines that are already in place. After hydration the island loads `controller.ts` (the only file that imports `maplibre-gl`) and `/map/network.json`.

- No WebGL, unreadable tiles or a failed import: the preview stays, with "The map couldn't load here. The lists below have everything it shows." If the basemap fails later, lines, stations and trains stay with a note.
- Without script: the preview, the lists and the shortcuts as links; switches are hidden.

## Data

- Every time is from the published Caltrain GTFS or 511's real-time feed, and every position says which. With `PUBLIC_SCENARIO=1` the real-time layer is the fixture's, labelled illustrative.
- Stations' places on the line: `apps/web/src/map/data/corridor.json` (30 stations; Stanford, event days only, is left out). Connections: `map/data/connections.json` and `public/map/connections/<station>.json`; the map draws only their bus corridors.
- The network file and ranks are in [`data/network.md`](data/network.md). `/map/network.json` is never in an island bundle; the service worker keeps it network-first.
- Platform plans: Diridon's is the scenario's (illustrative); every other station gets a Northbound and a Southbound track.

## Stack

- MapLibre GL JS 6 and PMTiles 4, on map routes only, after hydration. `maxPitch: 0`, `pitchWithRotate: false`, `touchPitch: false`; the page draws its own attribution.
- Tiles: production on R2 (`PMTILES_URL`, read by ranges); without it the committed dev fixture (z7–10, fetched whole). Another region's archive is beside it by name, `sac.pmtiles`, and its dev fixture is `dev-sac.pmtiles` (`lib/region.ts` › `regionTiles`). See `tools/map/README.md`.
- Style (`baymap/style.ts`) comes from tokens.json in both themes. `ORDER` is the layer order, bottom to top. Traffic goes just under `slot-traffic`, above roads and under every transit layer; the train layers sit under `slot-vehicles`, and Caltrain's station names are on top of everything: no dot covers one.
- The root's data attributes (`data-band`, `data-shortcut`, `data-zoom`, `data-bearing`, `data-snapped`) follow the camera; styles and tests read them. A `PUBLIC_E2E=1` build adds `window.__caltripMap` and `window.__caltripTrains()`; a deploy never sets it.

## Motion

| what | how |
| --- | --- |
| shortcuts, snap, re-framing | Glide, length `brakeZoom` of the levels or `brake` of the on-screen travel, whichever is longer |
| zoom buttons, compass | `brakeZoom` of one level |
| a report correcting a train | Glide, at most 600 ms (over 2 km it jumps); 2 s on the `vehicles` stream |
| a station's mark or name arriving | fades over the Roll; nothing slides |
| going to one system | the lines part and the trains ride out in one Glide |
| the sheet's height | Doors |
| a pane toggle during a Glide | re-aims the Glide at its own end with the new padding (`repad`) |
| loops | only the picked badge's Signal pulse and the Station banner's dot |

Reduced motion: camera moves are instant, marks hold still between reports, nothing rings or pulses, everything appears in place.

## Tests

Unit tests sit beside the code. Browser tests are `apps/web/e2e/map-*.spec.ts`: build as CI does, `pnpm build:e2e` (it clears `PMTILES_URL`, and writes `dist-listed/` too, the site with Sacramento listed), then `pnpm e2e`. (With `PMTILES_URL` in the build, every map test fails on a port other than 4321: the bucket's live CORS policy, set by hand, is narrower than `tools/map/r2-cors.json`.) `e2e/live.ts` answers the live host and fixes the clock at a weekday 5:57 PM; `e2e/fixtures/` is test data and is never served. `map-parity.spec.ts` runs only with `PARITY=1`.

## Performance budget

- Tiles ≤ 40 MB hosted, dev fixture ≤ 2 MB. `/map/network.json` ≤ 150 KB gzip. On `/map/` LCP only warns, over 2.5 s: it measured 4.0 to 5.1 s on every pull request of Dec 25 to 27, 2026, so failing on it would say nothing about a change. CLS fails over 0.05; blocking time isn't asserted.
- **A map page's first script is ≤ 90 KB gzip**, inline scripts included, and never holds MapLibre or the schedule JSON. The build that counts has the live URL: `pnpm build:e2e`, then `pnpm check` (`scripts/script-size.mjs --check`); `e2e/script-size.spec.ts` holds it too. Measure with `pnpm --filter @caltrip/web size`.
- The deploy also sets `PUBLIC_SENTRY_DSN`, whose inline loader no measured build carries (#263).
- Four entries (`islands/BayMapBay.tsx`, `BayMapLines.tsx`, `BayMapArea.tsx`, `BayMapStation.tsx`), each with only its own mode; the others load after hydration (`modes.ts`). `e2e/map-modes.spec.ts` checks this.

What costs bytes without looking like it (worth knowing, not worth contorting code for a few hundred bytes):

- A lazy module that value-imports something a first script carries (`words.ts`, `chips.ts`, `SYSTEM_NAME`, the kit's motion values or TrainMark) makes Rollup split that module into its own chunk, and every map page pays. So the Lines view, `lineSwitch.ts`, `LineChips.tsx` and `lineLabel.ts` import only types from the core and restate small helpers; `lines/Diagram.test.tsx` holds the copies equal.
- What the train card shares with the pane is handed over as one `parts` prop; the Bay mode's kit reaches Lines through `import()` (`kitOf`); the island hands Lines its state positionally (`islandLive`).
- `pane/part.ts` is one chunk for the Bay and Area modes; the Station page must not import it.
- The pane doesn't Arrive on first paint, because its title is the page's LCP.
