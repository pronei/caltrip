# Handoff — `map` thread

Harvested verbatim from the thread's pull-request descriptions on 2026-10-24. Source material for pass 2; move anything still true into the specs and delete this file at the end of the pass.


## PR #15

The live map from `docs/map.md`: one MapLibre map that snaps between **Line**, **Area** and **Station**, on `/map`, `/map/[station]` and `/map/[station]/platforms` (62 static pages). Four commits: the asset tools, the map core, the routes, and stubs aligned to the kit's props.

### What's in it
- **`tools/map`** (no `build` script, so nothing here runs in CI's `pnpm build`; `check` runs without the network):
  - `build-tiles.mjs`: `pmtiles extract` of the Protomaps daily build for the corridor bbox. Each tile is cut down to what the style draws: water, highways and major roads, three properties.
  - `build-glyphs.mjs`: Archivo SemiBold and Bold as SDF glyphs, made with fontnik from the upstream TTFs at a pinned commit, with the OFL alongside.
  - `build-corridor.mjs`: Caltrain GTFS → the 30 stations with scheduled service (zone, Express stop, days served, distance along the line), the line stitched SF → Tamien + South County → Gilroy, and the fixture day's 112 trips.
  - `build-connections.mjs`: regional GTFS → routes within 350 m of each station, for the cards and the Area tier's lines.
  - `check-assets.mjs`: holds the committed assets to the spec's budgets.
- **Style** (`apps/web/src/map/style.ts`): generated from `tokens.json` (land `canvas`, water `water`, roads `map-road`, line `ink`) in both themes. The agency colours live here, not in tokens. Roads and creeks appear only at Area zooms.
- **Tiers**:
  - Line: fits the rotated line itself rather than its bounding box. Turned on an upright phone; north-up otherwise.
  - Area: centred on the station, zoomed to keep both neighbours in view.
  - Station: the PlatformPlan, while the map dives in and fades out.
  - Pinch, wheel, the SegmentedControl and station taps all snap. There is no free zoom. Each tier has a real URL, so Back moves up a tier.
- **Trains**: a GeoJSON layer of TrainMarkers that glide along the line between 15 s updates (Glide easing, `requestAnimationFrame`). TrainChips are HTML, placed every frame: never on the line, another chip, a station or a train. Station names sit on the other side of the line; a chip covers one only when nothing else fits, and a displaced chip gets a hairline leader. Checked in the browser: 0 chips touch the line, on both layouts.
- **HTML first**: every page renders completely on the server. That covers the sheet, the station list (the keyboard route) and the line as SVG in the Line camera's projection, which is the first paint and what shows with JS off. MapLibre, PMTiles, the worker and MapLibre's CSS are imported only from `map/controller.ts`, after hydration. `/` loads none of it.
- **Text equivalents**: every tier lists its trains in words ("Southbound Local 152, leaving San Francisco"). The canvas is `aria-hidden`.

### Budgets, measured
| | spec | measured |
| --- | --- | --- |
| dev fixture (`apps/web/public/map/dev.pmtiles`, z7–10) | ≤ 2 MB | **0.36 MB** (the raw extract is 2.3 MB) |
| hosted tiles (z7–14) | ≤ 40 MB | **4.4 MB** (raw 53 MB). Built but **not uploaded**: the R2 steps are in `tools/map/README.md` |
| MapLibre only on `/map` routes | `client:visible` | `/` loads React and NowCard only |
| first paint of the Line tier, throttled 4G | < 1.5 s | **FCP 456 ms, LCP 512 ms** on Lighthouse's slow 4G (150 ms RTT, 1.6 Mbps, CPU ×4). The interactive map is ready at 5.3 s on slow 4G, 1.9 s on 4G (MapLibre + worker ≈ 440 KB gz) |

### Data honesty
- Every fixture time in `docs/data.md` matches the published GTFS (feed 20260922) exactly: 526 18:20 → 18:59, Diridon 153 / 527 / 155 at 17:58 / 18:22 / 18:28.
- **Positions** replay the published timetable from 5:57 PM. At 5:57 the replay reproduces the fixture's eleven trains (150 at Hillsdale, 153 boarding at Diridon, …); after that, trains keep to the timetable. They're estimates, so they're labelled `[ILLUSTRATIVE]`.
- **Connections** come from each agency's GTFS. Diridon's cards carry the fixture's illustrative times; elsewhere the cards say times aren't shown yet. Highway 17 Express has a card but no line, because Santa Cruz METRO's feed 404s on 511.
- **Diridon's platform plan** is the fixture's: illustrative, schematic. Other stations get one platform per direction, as GTFS lists them, with no invented track numbers.

### Stand-ins to swap
- **Kit stubs** (`apps/web/src/map/stubs/<Name>Stub`, using thread/kit's props): SegmentedControl, Compass, ScaleBar, Legend, Provenance, ConnectionCard + LogoWell, DepartureRow + TimeDisplay / DelayTag / TrackPill, PlatformPlan, Sheet. Swapping is an import change, with two exceptions:
  - **PlatformPlan** needs two additions I'd propose to the kit: `trackLabels` (29 stations have no published track numbers) and a train `direction` (northbound trains arrive at the south end).
  - **Sheet**: the kit's is a dismissable dialog with Close, while the map's is always present, resizes from its handle, and becomes a side panel via CSS. That needs a decision on what Close means over the map.
- **`apps/web/src/map/data`** uses `docs/data.md`'s shapes; replace it with `@caltrip/data`.
- **`replayFeed()`** has the subscribe shape the `services/live` SSE client can take over.

### Where this departs from `docs/map.md`
1. **No sprite file.** Station and Express dots are circle layers, which recolour per theme and need no request. TrainMarkers are drawn at runtime per theme, and the compass is the Compass control.
2. **"40° on phones"** is MapLibre bearing −40. The corridor runs about 320°/140°, so −40 stands it upright with San Francisco on top.
3. **Snaps** use the Doors curve over 640 ms, because 220 ms across five zoom levels is a jolt. Markers glide for 2 s after each update.
4. **Area**: tapping the focused station opens the Station tier; tapping a neighbour re-centres the Area on it.
5. **Attribution** is page markup, always visible above the sheet, instead of MapLibre's control, which would sit under the sheet.
6. **BART and Muni Metro** have no colour in the spec, so they're coloured by mode: BART takes the rail purple, Muni Metro the light-rail green.

### Found along the way (other threads)
- **Fonts**: `tokens.css` asks for "Archivo" / "Overpass Mono", but `@fontsource-variable` registers "Archivo Variable" / "Overpass Mono Variable", so **the app currently renders in system fonts**. Map labels are real Archivo via the glyphs. The fix belongs in the kit's font stack or `Base.astro`.
- **Contrast**: main's dark-theme Express TrainChip is white on `#ff5a5f` (3.05:1). The kit's `on-signal` (PR #1) fixes it. Until then axe flags it on dark Station tiers; it's the only violation.
- **docs/data.md**: Santa Cruz METRO is 511 operator `CR`; `SC` is VTA.
- **Fare zones**: GTFS `farezone_attributes` puts South San Francisco and San Bruno in zone 1, Redwood City in zone 2 and Sunnyvale in zone 3. thread/screens-station's `stations.ts` has each one zone higher.

### Verification
- `pnpm build && pnpm check` pass, including 31 vitest tests and the asset check. Each commit was also built from a clean worktree with `--frozen-lockfile`.
- Playwright against dev and the production preview:
  - Screenshots: each tier at 390×844 and 1440×900, light and dark.
  - 19 interaction checks: tap Line → Area → Station, the SegmentedControl, Back, pinch in and out, wheel, keyboard-only through the station list, the Compass reset, and reduced motion making snaps instant.
  - Behaviour: a train sampled through an update glides over 2 s with its chip following; no console errors; pages render with JS off.
  - axe (WCAG 2.2 AA): no violations apart from the TrainChip contrast above.
- Not done: no upload to R2 (no credentials; with `PMTILES_URL` empty the app uses the dev fixture). No VTA vehicles, because the fixture has none.
