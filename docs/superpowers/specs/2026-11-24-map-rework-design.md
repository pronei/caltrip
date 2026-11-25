# Map rework: a Bay Area rail map with Caltrain at its centre

Date: 2026-11-24. Status: approved by the owner, 2026-11-24. Nothing here is built yet; the six packages under "How it splits" each have a plan in [`docs/superpowers/plans/`](../plans/) and a brief in [`docs/roadmap/`](../../roadmap/) (WP15 to WP20).

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction. Values marked *start* are starting points to tune by eye during the build.

Mockups, from a throwaway prototype on the real stack with real line shapes (train positions and traffic in them are illustrative): [`docs/design/map-rework/shots/`](../../design/map-rework/shots/). The prototype itself is in [`docs/design/map-rework/mock/`](../../design/map-rework/mock/); it is a reference for the look, not code to keep.

## Intent

Today's map shows one line in three locked views. A rider can't turn it, can't see what their station connects to until they are zoomed in, and can't tell a train 511 placed five seconds ago from one it placed five minutes ago. The owner rode train 162 out of San Bruno while the map drew it at San Francisco.

The map becomes a map of Bay Area rail with Caltrain at its centre: every system a Caltrain rider can change to, drawn as lines, with trains that move and say how sure the map is of where they are. A rider should be able to answer three things at a glance: where is my train, what can I change to and where, and how bad are the roads right now. **(owner, across the 2026-11-18 to 2026-11-24 conversation)**

## Goals

1. **A free map.** Pan, pinch-zoom and two-finger rotate. Bay, Line, Area and Station are shortcuts to framed views, not locks. No tilt. **(owner: "ignore tilt, just rotation is fine"; free map with the views as shortcuts)**
2. **It opens on San Francisco and the South Bay**, not on the whole line: no Gilroy, no Antioch in the first view. The rest is there when the rider moves the map. **(owner)**
3. **Other systems as lines:** BART (East Bay included), VTA light rail, Muni Metro, ferries. Ferries start switched off. **(owner; Muni Metro and the two regional railways below are a call)**
4. **One colour per system** while more than one system is switched on. With exactly one system on, each of its lines takes its own colour and name. **(owner)**
5. **Trains move and say how fresh they are:** one ring when a position is reported, a halo that widens as the report ages, a tail as long as the stretch just covered. The one continuous pulse is a train the rider has picked. **(owner: "Ring, halo, tail"; how a train gets picked is a call, below)**
6. **Trains keep moving between reports**, advanced along the line by 511's expected stop times and corrected when a report arrives. **(owner: "interpolation + feed correction in case of delays")**
7. **A station's mark shows how well connected it is:** one arc per connecting rail or ferry system. **(owner asked for the level of connectivity; the arcs are a call, shown in the mockups and not objected to)**
8. **Area:** zooming in near a station settles on that station's surroundings (a snap), with its connections and their live trains in view. **(owner)**
9. **Station:** the schematic stays its own view. It shows a train only when the train is really arriving, standing or leaving, with "Now arriving", "At the platform" and "Now departing" for the short time each is true. **(owner)**
10. **Road traffic, cars only, as a heat layer**, drawn under every transit line and never over one. The owner provides a TomTom or HERE key. **(owner)**
11. **Separate legends:** systems, Caltrain's train services, position marks and stops each have their own key. Express stops are told apart from other stops more clearly in the side pane. **(owner; the pane's final look is a follow-up with Claude Design)**

## Non-goals

- Tilt, 3D buildings, terrain, a globe.
- New bus lines, or live buses. Buses stay as they are now: connection cards near a station without times, and up to two dashed corridors with their stops on the map when zoomed in on a station.
- Planning a trip across systems. Plan stays Caltrain only.
- A "by car against by train" comparison. The mockup's card is a later add-on: it needs travel-time calls on top of the heat layer. **(call)**
- Station pages, boards or fares for other systems.
- Following a train with the camera.
- Republishing the Design System (the release check, #72, does it once, after this).

## Anti-goals

The work has failed, even if it runs, if any of these is true:

- A train is drawn somewhere with more confidence than the data has. Every mark's style says whether its position is reported, estimated or from the timetable, and the sheet says the same in words.
- Anything illustrative reaches a production build. `apps/web/scripts/honest.mjs` keeps failing the build on fixture values.
- An agency's logo or wordmark appears anywhere. Systems are named in words; line colours are colours, not marks.
- Many marks loop at once. Only a train the rider picked pulses continuously (and a train boarding at the Station view). Everything else moves once, when something changes.
- Traffic is drawn over a transit line, or in a red that reads as Express.
- A system's colour is the only thing that says which system it is. Each has its name on the map, in the sheet and on its toggle.
- The map can't be used without dragging or a two-finger gesture (WCAG 2.2: 2.5.1, 2.5.7), or without a pointer at all (2.1.1).
- The map page stops working without script, or its first paint moves when the map arrives.
- The live service spends more than each 511 key's 60 requests an hour, or disguises traffic between keys (`CLAUDE.md`).

## Constraints

- **Stack:** MapLibre GL JS 6.15 (a lazy chunk, loaded only on map routes), PMTiles 4.5, Astro static output, islands on Preact compat, the kit on React 18 and 19. No new map or animation dependency (no deck.gl). **(call)**
- **Budgets:** the map page's first script, before MapLibre, stays at or under 70 KB gzip (it is 43 KB today) and `pnpm check` holds it. Lighthouse CI: LCP at or under 2 s, CLS at or under 0.05. Hosted tiles at or under 40 MB, the committed dev fixture at or under 2 MB (`docs/map.md`).
- **511 quota:** five authorized keys, 60 requests an hour each, plain round-robin, 300 an hour in all. Today's polling spends 152. This work may spend up to 240 *start*, leaving headroom for a retired key (#154).
- **One live service instance** in production (`services/live`, Fly.io).
- **The devbox has no secrets.** Everything must build, run and be verified with the live service in replay mode, so the recordings in `services/live/testdata` must grow to cover the other systems.
- **Pages stay pages.** `/map`, `/map/<station>` and `/map/<station>/platforms` remain static pages with their own titles, links that work without script, and the text list of trains. No client router.
- **Motion** uses the grammar (`packages/ui/src/tokens/motion.json`, `motion.css`): Arrive, Depart, Glide, Roll, Signal, Carry. Figures never fade. Every animation has a reduced-motion twin; under reduced motion trains jump on each update and nothing pulses.
- **Kit rules:** real elements, 44px targets, colour never alone, 4.5:1 text contrast, and 3:1 for lines and marks against land and water (WCAG 1.4.11) in both themes.

## Approaches

Three ways to get there were considered.

**A. Greenfield the map page (chosen).** A new map module built around a network of systems, lines and stations, with a free camera and layers. The routes, the no-script fallback, the kit's Sheet and PlatformPlan and the live client carry over; `controller.ts`, `tiers.ts` and `collision.ts` are replaced. It costs the most up front and is the only one that fits a free map: today's controller disables every gesture and its label and chip placement are tuned for three fixed framings. **(owner: "greenfield the entire map page if you have to")**

**B. Extend today's map.** Keep the three locked views, add a fourth "Bay" view and the other systems as extra layers. Cheapest, keeps today's polish. Rejected: it can't rotate or pan, which the owner asked for, and the compass keeps having no job on desktop.

**C. A second map beside the first.** Leave the Caltrain map alone and add a separate Bay explorer. Low risk. Rejected: two maps to keep honest and consistent, and the Caltrain map keeps its problems.

## Design

### Views and the camera

| Shortcut | Frames | URL |
| --- | --- | --- |
| **Bay** (default) | San Francisco to San Jose Diridon, every switched-on system | `/map` |
| **Line** | The whole Caltrain line, San Francisco to Gilroy | `/map` with the Line framing chosen in the page **(call)** |
| **Area** | One station and about 1.5 km round it | `/map/<station>` |
| **Station** | The schematic of that station | `/map/<station>/platforms` |

- The shortcuts are plain links, as today, so they work without script; with script a plain click moves the camera in place. Bay and Line share a page because without script they are the same page. **(call)**
- A shortcut is a framing and nothing more. What is drawn follows the zoom level alone (below), never which shortcut was pressed, so Line is Bay's content with Gilroy in frame. The control shows a shortcut as selected only while the camera sits at that framing; once the rider moves the map, none is. **(call)**
- **Free movement:** drag to pan, pinch or wheel to zoom, two fingers to rotate. `maxPitch` stays 0. The camera is held inside the Bay box (below) and between zoom 8 and 15 *start*.
- **The snap:** when a gesture ends at zoom 12.5 or closer *start* with a Caltrain station within 600 m *start* of the centre, the camera eases to that station's Area framing (bearing kept), the sheet becomes that station's, and the address becomes `/map/<station>` with `history.replaceState`. Moving away again releases it. Only Caltrain stations snap. **(call)**
- On a phone the Bay and Line framings start turned 40 degrees so the line runs down the screen, as today; desktop starts north-up.
- **Controls** float over the map: back and title with the LiveDot, the shortcut control at the bottom, and a column of compass, locate, zoom in and zoom out. The compass now always has a job: it shows the bearing and a tap returns to the starting bearing for that screen. Zoom buttons and the shortcuts are the alternative to pinching and dragging; the map region takes focus and MapLibre's keyboard handler moves, zooms and turns it. **(call)**
- **Locate** asks for the position only on a tap, centres the map there, and stores nothing (the place-search `locate()` already does this). **(call)**
- First paint is still the SVG preview, now drawn in the Bay framing with the other systems' lines from the build, so the lines are where the map will put them when it fades in.

### Systems

| System | Lines drawn | On at first | Position source |
| --- | --- | --- | --- |
| Caltrain | The line, in ink, thickest | Yes | 511 positions, moved between reports |
| BART | All lines | Yes | Estimated from BART's own stop-time feed (BART publishes no positions) |
| VTA light rail | Blue, Green, Orange | Yes | 511 regional feed |
| Muni Metro | J, K, L, M, N, T | Yes **(call)** | 511 regional feed |
| Ferries | SF Bay Ferry, Golden Gate Ferry | **No (owner)** | 511 regional feed where it has them, else the timetable |
| Regional rail | ACE, Capitol Corridor | No **(call)** | 511 regional feed where it has them, else the timetable |

- **Timetables beyond Caltrain's are made only for ferries and regional rail** (a few dozen trips a day each), and only if the regional feed turns out to carry neither positions nor predictions for them. BART, VTA and Muni get no timetable in this work: their trains are drawn only while their feed is live. When a system's feed is silent its lines stay, its trains go, and its row in the sheet says "No live data right now". **(call)**
- A rider's choices of systems are kept on the device (`localStorage`) and are not in the address. **(call)**
- **Colour:** each system has one colour token per theme (*start* values are the mockups': BART blue, VTA violet, Muni ochre, ferries navy and dashed, regional rail green). Caltrain is `ink`. They go into `tokens.json` as a new `system` group, checked for 3:1 against `canvas` and `water`.
- **One system on:** its lines take the agency's own line colours, drawn side by side where they share track, each on a thin dark casing so a pale line (BART's yellow) still reads, with the line's name written along it and a key of line names in the sheet. Turning a second system on returns every system to one colour. It follows the toggles, not what is in view, so colours never flip while panning. **(owner for the behaviour; toggles over view is a call)** Mockup: `02-bart-only-line-colours.jpg`.
- Where two systems run side by side (BART beside Caltrain at Millbrae), the other system's line is nudged aside at Area zoom so both read.
- Each system's name is written along its lines at Bay and Line zoom.

### What shows at each zoom

Three bands of zoom, not three modes. The Bay and Line framings both fall in the far band on most screens; the middle band is what a rider reaches by zooming in on a stretch of line; the snap to a station happens in the near band. **(call)**

| | Far (zoom under 10.6 *start*) | Middle (10.6 to 12.5 *start*) | Near (over 12.5) |
| --- | --- | --- | --- |
| Caltrain stops | All as marks; Express stops and places to change named | All named | All named |
| Other systems' stops | Not drawn | Small marks | Marks, named |
| Caltrain trains | Chips with numbers on desktop; dots on a phone, with a chip for a picked train only | Chips | Chips |
| Other systems' trains | Dots | Dots | Dots |
| Bus corridors | Not drawn | Not drawn | Up to two per station, dashed, with stops, as today |

### Stations and how well connected they are

- A Caltrain stop is a white mark with an ink ring; an Express stop is larger and heavier, as now.
- **A place to change** carries one arc per connecting rail or ferry system round the stop's mark, in that system's colour: a full ring for one system, two arcs for two, and so on. The systems are named in small type under the station's name ("Millbrae · BART"). The arcs show whether or not that system is switched on: where a station connects is a fact about the station. Mockups: `01-bay-desktop.jpg`, `08-what-the-marks-say.jpg`. **(call)**
- A station connects to a system when one of that system's stations is within 450 m of it *start*, worked out at build time, with a short hand-kept list for exceptions. Buses never add an arc; they stay in the sheet.
- The side pane's station list marks Express stops with the word as well as the mark. A brief for Claude Design covers the pane's final look (the list, the four keys, the system rows); until it returns, the mockup's layout is the default. **(owner: follow up with Claude Design)**

### Trains: what a mark says

Mockup: `08-what-the-marks-say.jpg`. **(owner)**

| State | Mark |
| --- | --- |
| Just reported | A crisp dot; one ring goes out (Signal's shape, once) and is gone |
| Report ageing | The same dot with a still halo that widens with the report's age, up to a cap at 3 minutes *start* |
| Estimated only (BART; any train placed from stop times) | A smaller dot with no hard edge: halo only |
| From the timetable alone | Hollow, as the line strip draws it today |
| Moving | A tail behind the mark along its line, as long as the stretch covered in the last 30 s *start*; it also shows direction |
| Standing at a stop | No tail |
| A picked train | The one continuous Signal pulse (see "Picking a train") |

- Caltrain's trains keep their numbered chips (DOM, as now, at most about 20). Other systems' trains are drawn by the map itself (circle and line layers), so a few hundred cost nothing.
- **Between reports** the page moves each train along its line toward its next stop so that it arrives at the expected time, and stops it there if nothing new has come. A new report corrects the mark with a Glide of at most 600 ms. It never runs past the next stop on its own. Under reduced motion marks jump on each update.
- The key in the sheet names each state in words, and the sheet's list of trains says it per train ("Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago").

### Picking a train

All of this is a call: the map tracks no selection today.

- **Nothing is picked when the map opens.** The saved trip can't decide it: every new rider is given a default saved trip (San Francisco to Palo Alto) and the device can't tell that from a choice, so the map would pulse a train most riders never chose.
- **A Caltrain train is picked** by tapping it on the map, by choosing its row in the sheet's "Trains now" list (a visible list of real buttons, which replaces today's hidden-only list and is the keyboard's way in), or by arriving from that train's Ride page or the Now hero, which link to `/map?train=522`.
- **Picked, it** pulses on the map and gets a card at the top of the sheet: service and number, where it is in words, its next stop and expected time, its delay, where the position came from, a "Ride the 522" link to `/ride/522`, and a close button that clears the pick. The pick lives in the address (`?train=522`), so it survives a reload and can be shared. It is not stored.
- **Another system's train** can be tapped too: it pulses and the sheet shows one line (system, destination where the feed gives one, next stop and time, source) with the same close button. There is no page to link to.
- Tapping a Caltrain station goes to its Area, as today. Other systems' stations don't respond to a tap in this work.

### Area

- The sheet is the station's: its name and facts, then **next departures for each connecting rail or ferry system**, each row saying its source ("live from 511", "estimated from BART's stop times", "from the timetable"), then the bus connection cards as today (no times). **(owner: connections and their live views visible in Area)**
- The map shows the connecting systems' stops with names, their lines nudged apart, their trains moving, and the dashed bus corridors as today.
- A row says "from the timetable" only for a system that has one. For BART, VTA and Muni a silent feed shows "No live times right now" in place of rows.

### Station

Mockup: `07-station-states.jpg`. **(owner)**

- The schematic (kit `PlatformPlan`) stays a separate view with no basemap. It is redrawn to be clean at every size (the owner found it rough): tracks with ties, platforms as labelled slabs, north to the right as now.
- **A train is drawn only while one of three states is true**, each with a banner under the plan:

| State | When *start* | Banner |
| --- | --- | --- |
| Now arriving | From 60 s before the expected arrival | "Now arriving · Express 522 · southbound platform" |
| At the platform | From arrival to the expected departure | "At the platform · boards now, leaves 6:39" |
| Now departing | For 30 s after departure | "Now departing · next stop Mountain View" |

- The states run on the page's clock against 511's expected times, so they don't wait for a poll to land on the right second, and each update corrects them. If 511's position feed says the train is stopped at this station, that wins. With no live data there is no train on the plan and no banner: the timetable alone never claims a train is at the platform.
- The banner's dot is the Signal pulse (this is the second and last thing allowed to pulse). The words themselves don't blink: blinking text is harder to read. **(call, on the owner's "slow flashing text")**
- The next train on the other track is a dashed outline with its number and "in 13 min". The departures list below gains the same status words.

### Traffic

Mockups: `03-bay-traffic.jpg`, `04-peninsula-traffic.jpg`. **(owner for the layer and the key; the rest is a call)**

- **Source: TomTom**, with the owner's key. 511 has no open speed feed (its traffic API is incidents and work zones), and Caltrans publishes none for this district. TomTom's flow data comes as vector tiles with a speed relative to free flow.
- **The live service fetches, the page draws.** On a timer the service fetches the flow tiles covering the Bay box at one zoom, keeps freeways and highways slower than usual, and serves the result as one small file the page asks for while the layer is on. The key stays on the server, no rider's request reaches TomTom, and TomTom's bill doesn't grow with riders.
- **Only roads slower than usual are drawn**, in four steps (*start*: under 75%, 50% and 25% of free-flow speed, and closed), in a ramp from amber to oxblood that goes into `tokens.json` and stays away from `signal`. At Bay zoom it is a heat glow; zooming in, the glow gives way to coloured stretches of road. Width grows with slowness as well as colour, and the key names the steps in words.
- It sits under every transit layer and no transit line is dimmed for it. **(owner)**
- Off at first. When on, the sheet says where it is from and how old ("Traffic from TomTom, 2 min ago"), and TomTom's attribution shows beside OpenStreetMap's.
- **Request budget:** about 30 tiles every 3 minutes *start*, 14,400 a day. A daily cap in the service stops fetching before the allowance is spent, and the layer then says traffic is unavailable.
- **Two things must be confirmed with the key in hand before this is switched on:** the real free allowance (TomTom's pages give two different figures), and that its terms allow this (drawing its traffic over a map that isn't TomTom's, and serving a reduced copy from our server). If the terms forbid the reduced copy, the fallback is the page loading TomTom's tiles directly with a key locked to the site's domain; if they forbid a non-TomTom map, the layer doesn't ship.

### Data: the network

- A new build tool beside the others in `tools/map` reads the 511 regional GTFS (the feed the connections tool already uses) and writes the network: systems, their lines (name, the agency's colour, a simplified shape, and the line's stops in order with each one's distance along the shape), stations, and which Caltrain stations connect to which systems. The live service reads the same file to place trains. It is committed, checked without network by `check-assets`, refreshed weekly by a workflow that opens a PR, and never bundled into a page's first script. Budget 150 KB gzip *start*.
- The same refresh rebuilds the bus connections for a current weekday and Saturday, which is what #128 asks for (the cards and the per-station corridor files the Area map draws both stay), the BART and VTA stations place search uses (#137, PR #129), and, if they turn out to be needed, the small timetables for ferries and regional rail. One GTFS download, one weekly PR.
- **Tiles** are rebuilt for a wider box, about lon −123.1 to −121.2, lat 36.9 to 38.3 *start*, so the map has water and roads wherever a rider pans. Same layers as now (water, major roads), same budgets.

### Data: live

- **One request for everyone.** 511's regional feed (`agency=RG`) returns every agency's positions, or predictions, in one response. The service takes other systems' trains from it. Whether Caltrain's own calls are replaced by it or kept beside it depends on a measurement the build starts with: the regional responses' size, how fresh Caltrain's entries in them are, and which operators publish positions at all.
- **BART** comes from BART's own open feed (stop-time predictions and alerts, no key, no positions), fetched every 30 s *start*. Its developer licence is read before this ships.
- **A new network view** from the service carries every switched-on-able system's trains: which line, how far along it, when that was true, whether it is reported or estimated, and the next stop with its expected time. One stream for the map; today's `vehicles` stream stays until the deployed site no longer uses it.
- **Placing a train without a position:** on its line's shape, between the stop before its next stop and that next stop, timed by the operator's expected times. For Caltrain the timetable gives the time at the stop just left, as #122 does now. For a system with no timetable the service remembers each trip's last expected time for a stop until that stop drops off the trip's list, and takes the order of stops from the network file. A trip first seen mid-run (after a restart, say) is drawn approaching its next stop, with no tail, until it has passed one.
- **Station connections view:** next departures per connecting system for a station, for the Area sheet.
- **Honesty:** every vehicle carries where its position came from; every sheet line and Provenance line says it; a system whose feed is late is marked stale on its own row.
- **Replay:** recordings for the regional and BART feeds, trimmed to the systems drawn, are added to `services/live/testdata` so a devbox with no key shows all of it, labelled illustrative as now. Recording needs a key, so it is a workflow the owner runs once.
- The open live-service issues from the QA pass sit in the same code and are fixed here: #153 and #154 (budget with few or retired keys), #155 (an old stop-times copy overriding a fresh fix), #156 (a train before its first stop reading "leaving"), #159, #161.

## Kit

New or changed, each with its README and preview, none published until #72:

- **System colour and traffic ramp tokens.**
- **Train mark key** and **connection mark**: small components that draw the states above for the legends, so the sheet's keys and the map's marks can't drift apart.
- **System row**: name, count, source line and a real switch (the kit's `Toggle`), for the sheet; a compact chip form for the phone's row over the map.
- **PlatformPlan**: the redraw and the three passing states.
- `Compass`, `ScaleBar`, `SegmentedControl`, `Sheet`, `TrainChip`, `LiveDot`, `Provenance`, `Legend`, `ConnectionCard` are reused as they are.

## Left to the builder

- The module layout of the new map code and how the old files are retired.
- The exact wire format of the network view, and whether it is one stream or one per system.
- How lines are nudged apart, how labels avoid chips, and the zoom thresholds.
- How connection marks are drawn (DOM markers or generated images).
- The simplification tolerance and file layout of the network data.
- Halo, tail and timing values within the *start* figures.
- Test design. At least: unit tests for placing and moving a train, the three Station states and the connection rule; the map's no-overlap browser test extended to the new controls at both sizes; Go tests against recorded regional and BART feeds.

## How it splits

Each is one thread, one branch, one PR, written up as an issue from this design.

| Package | What | After | Fixes on the way |
| --- | --- | --- | --- |
| **M1** Network data and Bay tiles | The build tool (lines with their stop order, stations, connections, bus cards and corridors), the weekly refresh, wider tiles | nothing | #128, #137, #164 |
| **M2** Live for every system | Regional and BART feeds, the network and connections views, replay recordings, placing and budget fixes | M1 | #153–#156, #159, #161 |
| **M3** The new map | Free camera, shortcuts and snap, systems and toggles, stations and connection marks, bus corridors, sheet and keys, the no-script preview; Caltrain trains live as today, with the trains list and picking a train | M1 | #162, #165 if they touch |
| **M4** Trains that move | Ring, halo and tail; moving between reports; other systems' trains and picking one; live connections in the Area sheet | M2, M3 | |
| **M5** Station states | PlatformPlan redraw, the three states and banner | M2, M3 (M2 added while planning: telling "arriving" from "at the platform" needs 511's expected arrival, one new field from the service, and the stopped-at flag is in M2's view) | |
| **M6** Traffic | The service's fetch and cap, the layer and key | M3; the TomTom key and the two confirmations | |

M2 and M3 can run side by side; so can M4, M5 and M6 once their parents are in, since they own different files. The release check (#72) follows.

## Open checks

Facts this design assumes and has not confirmed. Each is settled inside the package named.

| Check | Package | If it fails |
| --- | --- | --- |
| The regional feed's size, freshness for Caltrain, and which operators publish positions or predictions | M2 | Keep Caltrain's own calls; poll the regional feed more slowly inside the budget; place operators without positions from their predictions; for ferries and regional rail with neither, M1 adds a small timetable |
| BART's developer licence allows this use | M2 | BART's lines are drawn with no trains or times, and its row says why |
| The wider tiles stay under 40 MB | M1 | Cut the highest zoom outside the Caltrain corridor |
| Golden Gate Ferry, ACE and Capitol Corridor are in 511's regional GTFS with shapes | M1 | Draw straight stop-to-stop lines for a system without shapes; leave out one that is absent |
| TomTom's allowance and terms (above) | M6 | Fallbacks above |
| The map page's first script stays under 70 KB with the new module | M3 | Split more of it into the lazy chunk |
