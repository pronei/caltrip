# Live map

One map, three snapped zoom tiers. Free zoom is not offered: pinch or the SegmentedControl snaps between **Line**, **Area** and **Station** with the Doors easing; the bearing changes with the tier (40° on phones at Line so the corridor fills the portrait screen; north-up at Area; the Station tier is the PlatformPlan component, not tiles).

| tier | shows | basemap | sheet |
| --- | --- | --- | --- |
| Line | the whole corridor, every train as a TrainMarker with a TrainChip label, Express stops as big dots, station names where they fit | land, water, nothing else | "11 trains on the line", Legend, Compass, ScaleBar (10 km) |
| Area | one station and its neighbours at ~500 m scale; Caltrain black; each connection in its agency colour labelled along its line; a few streets; live markers for trains and (where 511 has them) VTA vehicles | land, water, major roads as hairlines, no POIs | the station's ConnectionCards with next departures, link to the station page |
| Station | PlatformPlan: tracks as rows, platforms, tunnel, depot, plaza, VTA stop, trains on tracks with status | none | DepartureRows boarding now |

Colours: Caltrain `ink`; VTA light rail `#2F8F4E`; VTA/other buses `#B36B00`; ACE / Capitol Corridor / Amtrak `#6E5BB7`; Highway 17 Express `#2F6DB5`. These are map-only and live in `apps/web/src/map/style.ts`, not in tokens.json (they are other agencies' lines, not our palette).

## Stack

- **MapLibre GL JS 6** (`maplibre-gl`), **PMTiles 4** (`pmtiles` protocol).
- **Tiles**: a Protomaps build clipped to the corridor bounding box (lon −122.60…−121.45, lat 36.95…37.85), zoom 7–14 only. Script `tools/map/build-tiles.mjs` downloads the Protomaps daily build via `pmtiles extract` for that bbox and writes `caltrain-corridor.pmtiles`; the dev fixture is a z7–10 extract (~2 MB) committed at `apps/web/public/map/dev.pmtiles`. Production tiles are uploaded to Cloudflare R2; `PMTILES_URL` points at them, empty means the dev fixture.
- **Style**: hand-written MapLibre style JSON generated from tokens (`land` = `canvas`, `water` = `water`, roads = `map-road`), with labels off at Line and a sparse road layer at Area. Glyphs: self-hosted PBF glyphs built from Archivo (`tools/map/build-glyphs.mjs` with `fontnik`), so map labels match the UI type. Sprite: station dot, express dot, compass.
- **Line geometry**: `shapes.txt` from the Caltrain GTFS; stations from `stops.txt` (the 30 stations SF → Gilroy incl. the South County ones).
- **Vehicles**: a GeoJSON source updated from the SSE stream; positions interpolated between updates with the Glide easing (requestAnimationFrame, never `transition` on the layer). Marker labels (TrainChip) are HTML markers with a collision pass so chips never cover the line; a hairline leader joins a displaced chip to its marker.
- **Attribution** "© OpenStreetMap contributors" bottom-right, always.

## Interaction

- Tap a station at Line → Area centred on it. Tap a station at Area → Station. The SegmentedControl mirrors the gesture; Compass resets bearing.
- Keyboard: the station list in the sheet is the accessible route through the map; every tier has a text equivalent (hidden list of trains and where they are).
- Reduced motion: snaps are instant, markers jump between updates.

## Performance budget

Tiles ≤ 40 MB total hosted, dev fixture ≤ 2 MB; MapLibre loaded only on `/map` routes (`client:visible`); first paint of the Line tier under 1.5 s on a throttled 4G run.
