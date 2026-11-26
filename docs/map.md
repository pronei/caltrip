# Live map

A free map of the Bay with Caltrain at its centre (WP17, the map rework's M3; design in [`superpowers/specs/2026-11-24-map-rework-design.md`](superpowers/specs/2026-11-24-map-rework-design.md)). A rider drags, pinches or wheels, and turns it with two fingers or ctrl-drag; it never tilts. Caltrain, BART, VTA light rail and Muni Metro are drawn as lines; ferries and regional rail are a switch away. **Bay**, **Line**, **Area** and **Station** are shortcuts, not locks. Zooming in on a Caltrain station snaps to it, and a Caltrain train can be picked and followed. The code is `apps/web/src/baymap/` and `apps/web/src/islands/BayMap.tsx`; the data helpers other pages share stay in `apps/web/src/map/` (`timetable.ts`, `model.ts`, `server.ts`, `corridor.ts`, `connections.ts`, `geo.ts`, `format.ts`, `plans.ts`, `tiles.ts`, `vehicles.ts`, `data/`).

## Pages and shortcuts

| shortcut | frames | address |
| --- | --- | --- |
| Bay (default) | San Francisco to San Jose Diridon | `/map/` |
| Line | San Francisco to Gilroy | `/map/#line` (Bay's page: without script the two are the same page) |
| Area | one Caltrain station and about 1.5 km round it, at the map's bearing | `/map/<station>/` |
| Station | the station's schematic (kit PlatformPlan), no basemap | `/map/<station>/platforms/` |

62 static pages (`/map/`, and an Area and a Station page for each of the 30 stations) and two data files. A shortcut is a framing only: what is drawn follows the zoom (below), never which shortcut was pressed. The shortcut control (a SegmentedControl of plain links) marks one only while the camera sits at its framing (centre within 2% of the viewport, zoom within 0.15, bearing within 3°; `shortcutAt` in `baymap/camera.ts`); once the rider moves the map, none is marked. A plain click moves the camera in place and sets the address with `history.replaceState`, so Back leaves the map; a modified click, or no script, follows the link. Links to `/map/...` in the sheet (the station list, Platforms, Map of the area, along the line) work the same way. Area and Station go to the snapped station, else the one nearest the centre.

- **Camera** (`baymap/camera.ts`, every *start* value one named constant): zoom 8 to 15; the camera's centre is held in the Bay box, lon −123.1…−121.2, lat 36.9…38.3 (the tiles' box), through MapLibre's `transformConstrain`. The centre, not the viewport: MapLibre's `maxBounds` would keep a 1440px window at zoom 9.06 or closer and push the Line framing's Gilroy under the sheet. An upright phone (under 900px wide and taller than wide) starts the Bay and Line framings turned −40°, so the line runs down the screen; anything else starts north-up. Area keeps whatever bearing the map has (a page opened on an Area starts north-up).
- **The snap:** when a rider's move (a gesture, a key, a zoom button, locate) ends at zoom 12.5 or closer with a Caltrain station within 600 m of the centre, the map eases to that station's Area framing (at least zoom 13, so it stays inside the snap), the sheet becomes the station's, the address becomes `/map/<station>/` (keeping `?train`), the title names the station, and its bus corridors are drawn. A move that leaves the range releases it: the Bay sheet, `/map/`. Moving within the range of the snapped station doesn't pull the map back. Only Caltrain stations snap. A tap on a Caltrain station's mark goes to its Area, which snaps.
- **Controls** float over the map: the header (back to Caltrip, the page's `h1` "Live map", the LiveDot); a column at the top right with the Compass (it shows the bearing; a tap returns to the starting bearing for this screen: 0, or −40° on an upright phone), "Show where I am" (asks for the position only on a tap, centres at zoom 13, stores nothing; a refusal says so in words) and "Zoom in" / "Zoom out" in `<nav aria-label="Map zoom">`; the ScaleBar and "© OpenStreetMap contributors"; the shortcuts at the bottom. On a phone the six systems are chips (kit SystemRow `chip`) in a row under the header. From 900px the sheet is a 400px panel on the right, the column sits just left of it and the shortcuts are bottom centre of the map area, with the scale and attribution above them up to 1200px and beside them from there. On a phone the sheet peeks at 92px and its handle opens it to half height; the camera keeps the peek's framing. The site header, tab bar and footer aren't drawn on map pages (`layouts/Base.astro`, #83). `apps/web/e2e/map-chrome.spec.ts` checks that no control covers another and each takes its own clicks, at both sizes and sheet heights, on all three kinds of page, and again after turning the map, snapping, switching BART off and picking a train.
- **Keyboard:** the map canvas takes focus (labelled "Map of Bay Area rail lines. Arrow keys move it, plus and minus zoom, shift with left and right turn it. Every train and station is also in the list after the map.") and MapLibre's keyboard handler moves, zooms and turns it. The zoom buttons and shortcuts do what pinching and dragging do (WCAG 2.5.7). The trains on the map are pointer-only duplicates (`tabindex="-1"` inside an `aria-hidden` layer); the sheet's "Caltrain trains now" list is the way to pick one by keyboard or screen reader.

## What shows at each zoom

Three bands of zoom (`band()`): **far** under 10.6, **middle** 10.6 to 12.5, **near** over 12.5. The Bay and Line framings fall in the far band at both sizes (Bay: 9.8 at 1440×900, 9.0 at 390×844; Line: 9.0 and 8.2).

| | far | middle | near |
| --- | --- | --- | --- |
| Caltrain stations | every mark; names for Express stops and places to change | all named | all named |
| other systems' stops | not drawn | small marks | marks, named |
| system names along the lines | yes | yes | no |
| Caltrain trains | chips on a wide screen; dots on a phone, a chip for the picked train only | chips | chips |
| other lines beside Caltrain's | on it | on it | nudged 4px off it |
| bus corridors (one station's) | no | no | up to two, dashed, with their stops and names |

## Systems

Caltrain (`ink`), BART, VTA light rail, Muni Metro, ferries and regional rail (ACE, Capitol Corridor), from the weekly network file (`packages/data/generated/network.json`, docs/data.md › Network) served to the page as `/map/network.json` (`baymap/server.ts` › `pageNetwork`: lines and stations without the feed's ids or stop lists, 17.7 KB gzip; never in an island bundle). The service worker keeps it network-first beside `/map/timetable.json`.

- **Switches:** the four rail systems are on at first, ferries and regional rail off. A rider's choice is kept on the device (`localStorage`, `caltrip.mapSystems`), never in the address; blocked, full or odd storage gives the defaults and the switches still work for the visit (`baymap/systems.ts`). A system with no lines in this week's data is listed as "Not in this week's data" and can't be switched on. The switches are in the Bay sheet (kit SystemRow), the phone's chip row, and from 900px in the Area sheet; without script they are hidden.
- **Colour:** with two or more systems on, each system is one colour (`system-bart`, `system-vta`, `system-muni`, `system-ferry` dashed, `system-rail`; tokens.json, 3:1 against `canvas` and `water` in both themes) and its short name is written along its lines. With exactly one system on, its lines take the agency's own colours, sit side by side 5px apart where they share track (sorted by id), each on a dark casing so a pale one (BART's yellow) reads, with each line's name along it and a key of names in its row. It follows the switches, never what is in view. Caltrain stays `ink`.
- **Side by side:** `baymap/server.ts` › `sideOf` works out, by a vote every 25 m along a line, which side of Caltrain's it runs on where the two come within 150 m; in the near band the line is nudged 4px away (BART at Millbrae, VTA at Mountain View and Diridon, Muni at 4th & King, ACE and Capitol Corridor south of Santa Clara).
- **Other systems' trains** are M4's (WP18). Their rows say "Trains appear when live data is connected".

## Stations and their marks

A Caltrain station is the kit's ConnectionMark, drawn by the map as an image per kind and theme (`connectionMarkSvg`, ids like `st-x-bart-light`): white with an ink ring, larger and heavier for an Express stop, and one arc per rail or ferry system a rider can change to there (`interchanges` in the network file: a station of that system within 450 m, plus a short hand list). The arcs show whether or not the system is switched on: where a station connects is a fact about the station. Its name carries the systems in small type underneath (Millbrae, with "BART" under it). Ranks (`baymap/labels.ts`): a place to change, then an Express stop, then the rest; names collide in that order. The sheet's list says "Express" in words beside each Express stop and names the systems each station connects to.

## Caltrain's trains

Positions are as before: the published timetable's (`apps/web/src/map/timetable.ts`, from `/map/timetable.json`, fetched once per page), with the live service's `vehicles` stream laid over them outside the scenario (`withLiveVehicles`). The island draws each train as a button (a dot and a TrainChip) that the controller places every frame; a new position glides along the line over 2 s (`VehicleAnimator`), and jumps under reduced motion. The dot's shape says how sure its place is, still (the motion is M4's): a crisp dot for a fresh report, a still halo once the report is over 90 s old, a smaller dot with no hard edge for a place estimated from 511's stop times (#122), hollow for the timetable alone, a ring for the picked train. Its colour is the service (`signal`, `limited-ink`, `ink-2`), which the chip names. The sheet's train key (kit MarkKey and TrainMark) says each in words.

## Picking a train

Nothing is picked when the map opens. A train is picked by tapping it on the map, by choosing its row in "Caltrain trains now" (real buttons in line order, `aria-pressed`, each said in full: "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago"), or by arriving at `/map/?train=522` from that train's Ride page or the Now hero ("See the 522 on the map"). The pick lives in the address (`?train=`), so it survives a reload and can be shared; it is never stored. `?train` takes a Caltrain number (1 to 4 digits) or, from M4, `<system>:<id>`; anything else is ignored (`baymap/selection.ts`). Picked, the train's chip carries the Signal ring (the map's one loop) and its card heads the sheet: service and number, where it is, how its place is known, its next stop with the expected time and delay (from the train's own live stream, `useLive(<number>)`, or the timetable, or the scenario's illustrative delay), "Ride the 522" and "Stop following the 522". A pick that isn't running says "Train 9999 isn't on the line right now." with the same way out.

## The sheet

The kit Sheet in its `persistent` mode. Its layout is the mockup's (`docs/design/map-rework/shots/01`, `05`, `06`); Claude Design's answer to [`design/map-pane-brief.md`](design/map-pane-brief.md) becomes a follow-up when it arrives.

- **Bay** ("Trains on the Bay now", the date and time): the picked train; Systems; Caltrain trains now with the Provenance line (`lib/positions.ts`); a train key and a station key, apart; the 30 stations as links; the unofficial line.
- **Area** (the station's name; zone, Express stop, "change for BART"): the picked train; the scenario's notices; Change here (each connecting system, "Departures appear when live data is connected" until M4, which fills the `live` slot); Caltrain from here (the next four departures, the trains nearby, Platforms and departures, Station page, the neighbours along the line); Connections within 350 m (ConnectionCards, as before); from 900px the system switches.
- **Station** (`baymap/station.tsx`, whole: its own live streams, clock and board): at the platforms (the trains on the plan, each with its state in words where the minutes would be), next departures, 511's notices, Map of the area, Station page; the plan where the map was (below).

## Station

The Station view (WP19, the map rework's M5) is the kit's PlatformPlan with no basemap, north to the right: tracks with ties, platforms as labelled slabs, a gutter of track names, and where the line leads at each end. It is laid out in pixels, not scaled, so it is crisp from 320 to 720px wide; Diridon's nine tracks (the scenario's) scroll in their box.

**A train is drawn only while one of three states is true**, each with a banner under the plan (`baymap/platform.ts`, `platformTrains`):

| State | When | Banner |
| --- | --- | --- |
| Now arriving | From `ARRIVING_S` (60 s) before 511's expected arrival | "Now arriving · Express 522 · southbound platform" |
| At the platform | From the arrival to 511's expected departure | "At the platform · Express 522 · boards now, leaves 6:39 PM" |
| Now departing | For `DEPARTING_S` (30 s) after the departure | "Now departing · Express 522 · next stop Mountain View" |

- The times are 511's own events for the stop (`arrivesAt` and `leavesAt` on a live departure, from `services/live`); with no arrival event the arrival is `expectedAt`, so the train is arriving until it leaves, then departing. A departure counts only when its provenance isn't `schedule` and it isn't cancelled: **the timetable alone never puts a train at the platform**. (A delay 511 gave at an earlier stop and carried to this one counts: it is 511's estimate, and the row says "live from 511".)
- **511's position wins:** a train the service marks `boarding` here (511's reported fix within 300 m of the station, the stop still predicted; it stays boarding past its expected time while the fix stays there), or a Caltrain vehicle the `network` view *reports* standing here, is at the platform whatever its times say, for as long as that holds (the banner then says "boards now" without a time already gone), even once 511 stops predicting the stop. An estimated place never holds a train. Without either, the times alone decide.
- **Where a train's run starts** (San Francisco, Diridon, Tamien, Gilroy, by the timetable) it is never "Now arriving": it is at the platform by its position, then departing.
- One train per track, the earlier first (a train standing by position before one only arriving); both directions can show, each with its banner.
- The states run on the page's clock (`useNow(live, 1000)`, one tick a second on this view) and each update from the stream corrects them. A **stale** station view (or a stale network view, for standing) draws no train and no banner, and the sheet says "Live times are out of date". With no live view at all the sheet says there are no live times rather than that no train is there.
- **The next train** on a track with no train in a state is a still, dashed outline at its approach end with its number and "in 13 min", or "in 13 min, scheduled" when the time is only the timetable's (`nextTrains`, within `NEXT_WITHIN_MIN`, 60 minutes). With no fresh live view it comes from the timetable.
- A train's track is its direction's (Northbound, Southbound); on Diridon's illustrative plan, the board's track. A train ending its run here isn't in the station's departures, so it isn't drawn arriving at a terminus.
- **Motion:** an arriving train enters with Arrive (solid: its number never fades), glides to the platform's middle and pulls out with Depart's curve; the banner's dot is the Signal pulse (with the picked train's ring, the only two loops on the map; the departing banner's dot is still). The words never blink. Under reduced motion every train is drawn in place and the dot is still.
- **Screen readers:** the plan is one image with a description of every train and its state; the banners are one polite status region, and a banner keeps its node while its words stay the same, so each state is heard once, when it changes.
- In the scenario the plan draws the fixture's trains standing at the station, labelled illustrative.

Tests: `baymap/platform.test.ts` (the states at their seconds, no train from the timetable or a stale view, standing wins, one per direction, the words), `baymap/station.test.ts` (the view with its live hooks stubbed), `packages/ui/test/platformplan.test.tsx`, and `e2e/map-station.spec.ts` (a train walked through on the page's clock, the words never blinking, reduced motion, no live data, and each state at 390×844 and 1440×900 in both themes with axe and no overlaps).

## First paint, and without the map

The page renders completely on the server: the sheet with its lists and links, and `baymap/Preview.tsx`, an SVG of the on-at-first systems' lines (thinned to 60 points each), Caltrain on top, its stations and the scenario's trains, in the Bay framing's projection (turned −40° on an upright phone, by the same media rule) inside the same padded frame the camera fits, so the map fades in over it with the lines where they already were. An Area page's preview frames the station. After hydration the island loads `baymap/controller.ts` (MapLibre, PMTiles, the worker and MapLibre's CSS; the only file that imports `maplibre-gl`) and `/map/network.json`. Without WebGL, if the tiles can't be read before the map is up, or if the import fails, the preview stays and a line under the header says "The map couldn't load here. The lists below have everything it shows." If the basemap fails after the map is up, the lines, stations and trains stay with a note at the bottom. Without script the page is the preview, the sheet's lists and the shortcuts as links; the switches are hidden.

## Data

Every time is from the published Caltrain GTFS (via `@caltrip/data`) or the 511 real-time feed through `services/live`; every position says which. With the scenario on (`PUBLIC_SCENARIO=1`) the real-time layer is the fixture's, labelled illustrative; the page renders its 5:57 PM on Thursday, Oct 22 and replays from there. Stations come from `@caltrip/data` at build time with their places on the line from `apps/web/src/map/data/corridor.json` (30 stations; Stanford, event days only, is left out). Connections: the cards from `apps/web/src/map/data/connections.json` and the per-station corridors from `apps/web/public/map/connections/<station>.json` (tools/map, refreshed weekly); the map draws only their bus corridors, since the network draws light rail and regional rail itself. Platform plans: Diridon's is the scenario's (illustrative); every other station gets a Northbound and a Southbound track.

## Stack

- **MapLibre GL JS 6** and **PMTiles 4**, loaded after hydration on map routes only. `maxPitch: 0`, `pitchWithRotate: false`, `touchPitch: false`; drag-rotate, touch zoom-rotate and the keyboard on; no MapLibre attribution control (the page draws its own).
- **Tiles**: the Bay archive, as docs/data.md and `tools/map/README.md` describe: production on R2 (`PMTILES_URL`, read by ranges), the committed dev fixture (z7–10, fetched whole, `map/tiles.ts`) without it.
- **Style** (`baymap/style.ts`), from tokens.json in both themes. Layer order, bottom to top (`ORDER`): land, water, creeks, roads (highways from zoom 8, the rest from 11), `slot-traffic` (empty: M6's traffic goes under every transit layer), bus corridors and their stops and names, other systems' casing, lines and names, Caltrain's casing and line, other systems' stops and their names, Caltrain's stations and names, `slot-vehicles` (empty, on top: M4's trains). Glyphs: Archivo SemiBold and Bold SDF (`tools/map/build-glyphs.mjs`).
- **The root's data attributes** (`data-band`, `data-shortcut`, `data-zoom`, `data-bearing`, `data-snapped`) follow the camera; styles and browser tests read them. A `PUBLIC_E2E=1` build also sets `window.__caltripMap` to the MapLibre map (CI's e2e job only; deploy.yml never sets it).

## Motion

Shortcut moves and the snap Glide, their length from the distance (`brakeZoom` of the zoom levels or `brake` of the on-screen travel, whichever is longer); zoom buttons and the compass take `brakeZoom` of one level. Trains glide between updates over 2 s. The picked train's Signal ring is the only loop. Under reduced motion every camera move is instant, trains jump and nothing pulses; the map fades in without a transition.

## Tests

Unit (`apps/web/src/baymap/*.test.ts`): the camera's framings, bands, snap and addresses; the switches and storage; the page network, its features and `sideOf`; the style's validity and order; station labels; picking and trains in words; chips and mark states; the sheets and the preview rendered to markup. Browser (`apps/web/e2e/`, `pnpm --filter @caltrip/web e2e` after a build with `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test`; `e2e/live.ts` answers that host and fixes the clock at a weekday 5:57 PM): `map-chrome.spec.ts` (above) and `map-free.spec.ts` (panning, zooming within 8 and 15, turning without tilt, the compass, keys, the snap and its release, Line and Bay, the switches and their memory, one system's colours, picking a train every way, no WebGL, locate, the phone's dots and chips, no script).

## Performance budget

Tiles ≤ 40 MB hosted, dev fixture ≤ 2 MB; MapLibre only on `/map` routes; the map pages' first script 54.0 KB gzip (cap 70 KB, `pnpm check`); `/map/network.json` 17.7 KB gzip (budget 150 KB). Lighthouse holds LCP ≤ 2 s and CLS ≤ 0.05 on `/map/`.
