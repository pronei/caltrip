# Map rework, second pass: the owner's notes

Date: 2026-11-27. Status: the owner's notes with what was decided; cut into four packages (WP21 to WP24, briefs in [`docs/roadmap/`](../../roadmap/)). The six packages of the map rework (WP15 to WP20, #174 to #179) are merged. These are the owner's seven notes from using the result, each set against what `main` does today, with a proposed shape and what is still open. Nothing here is built yet.

Lines marked **(owner)** are the owner's words. Lines marked **(call)** are the author's and open to correction. Values marked *start* are starting points.

## 1. Stops that read at every zoom

**(owner)** "Let each train stop (Caltrain, VTA, BART, etc) be density readable: the zoom levels should show only the stops of prominence (Express stops preferred), then deepening the zoom shows different stops around it."

**Today.** Three hard bands (`BAND` in `apps/web/src/baymap/camera.ts`). All 30 Caltrain marks are drawn at every zoom; in the far band only Express stops and places to change are named (`labels.ts`). Every other system's stops are hidden until zoom 10.6, then all appear at once; their names all appear at 12.5 (`style.ts`). So BART goes from no stops to fifty in one step, and a rank exists only for Caltrain.

**What current practice says.** Renderers that do this well rank every station once, from the data, and let the rank decide both what is drawn at a zoom and which label wins a collision ([OpenStreetMap's station-importance draft](https://wiki.openstreetmap.org/wiki/User:Rurseekatze/Station_Importance_Draft); [OpenRailwayMap's ranks, 2020](https://api.media.ccc.de/v/sotm2020-4312-ranks-for-rendering), which rank by the routes serving a station). Places to change count most ([Skyline-based sorting of rail stations, 2023](https://www2.mdpi.com/2220-9964/12/3/110)). And disclosure is one-way: zooming in only ever adds, zooming out only removes, with nothing popping in and out between ([Labeling vario-scale maps, TU Delft](https://repository.tudelft.nl/record/uuid:ccaddf77-5895-41e1-b957-ad9f3bc1bd7a)).

**Proposed (call).**
- Every station of every system gets a `rank`, worked out by the network builder (`tools/map`) and carried in `network.json`:
  - **0** a place to change between systems, a line's end, or where two of a system's lines part;
  - **1** a Caltrain Express stop; for other systems, a station served by two or more lines, or in the busiest third of its system by weekday trips;
  - **2** the rest.
- Marks and names each appear at a zoom set by rank, Caltrain one step ahead of the others, and only ever add as the rider zooms in:

| | Rank 0 | Rank 1 | Rank 2 |
| --- | --- | --- | --- |
| Caltrain mark | always | always | from 9.5 *start* |
| Caltrain name | always | from 9.5 | from 11 |
| Other systems' mark | from 9.5 | from 11 | from 12 |
| Other systems' name | from 10.6 | from 12 | from 13 |

- Where two names would still collide, rank decides which stays (it is already the sort key for Caltrain's).
- A mark arriving uses Roll (opacity, 180 ms); nothing slides. Reduced motion: it is simply there.
- With one system on, that system is treated as Caltrain is: its rank-0 and rank-1 stations show from the start.

**Open.** Whether "busiest third" is the right second tier for BART (most of its stations are on shared track, so "served by two lines" covers half the system).

## 2. With one system on, its trains ride their own lines

**(owner)** "When the view switches to only BART, use the motion grammar to move the respective train live dots to the appropriate line as necessary."

**Today.** With one system on, its lines are drawn side by side in the agency's colours, each offset by 5px from the next (`style.ts`). The train dots are still placed on the shared centreline (`trainLayers.ts` knows nothing of the offset), so in a BART-only view a Yellow-line train sits between the yellow and the red.

**Proposed (call).**
- A dot, its halo and its tail are drawn at their line's offset, and take the line's own colour while one system is on.
- When the switch to one system happens, the lines part and each dot **Glides** from the centreline to its line over the same time; switching a second system on Glides them back. One movement, lines and trains together.
- Reduced motion: they are drawn in place.
- The tap target stays where the dot is drawn.

## 3. A card for any train, with how it has run lately

**(owner)** "A card-like tooltip on hovering upon a live train dot (Caltrain, BART, VTA, etc) that shows additional details about that train, like an aggregated train timeliness that we shall maintain backend logic for, that analyses live data over a longer time horizon to show if it was late or early over the past 7 days / 30 days (toggles)."

**Today.** A train can be picked (tap, the list, `?train=`) and then has a card at the top of the pane. Nothing happens on hover. The service keeps no history: it is one 256 MB machine with no disk, and everything it knows is the last few minutes.

**Proposed, in two parts (call).**

*The card.*
- Hovering a train's dot or chip on a pointer device shows a small card beside it: which train (service and number, or system, line and destination), where it is, its next stop and time, how late it is now, how its place is known, and the timeliness line below.
- Hover doesn't pick. A click still picks, as now, and the picked card in the pane gains the same timeliness line. Focusing a train's button with the keyboard shows the card too. On a touch screen there is no hover: tap picks, and the picked card carries it.
- One card at a time; it follows the train as it moves; it loads with the map's lazy code. `/map/` is already over its script and blocking-time budgets (#200); that is fixed first.

*Timeliness.*
- The live service records, for each **Caltrain train on each service day**, how late it reached its last stop and its worst lateness on the way, from 511's predictions as it saw them.
- It serves one small file for all trains: per train, over the last **7** and **30** days, the days observed, the share on time, and the median minutes late. "On time" is within 5 minutes at the last stop *start*; Caltrain's own published definition is checked and used if it differs.
- The card shows it as words and a figure, with a 7 / 30 switch: "On time 26 of 30 days · usually 2 min late". With fewer than 3 days observed: "Not enough history yet". It always says what it is: "From 511's predictions as Caltrip recorded them".
- **Caltrain only at first.** A Caltrain number is the same train every day. BART, VTA and Muni have no timetable in the service and no train identity that lasts past the day, so there is nothing to compare a run against; their cards show the live details and no history. A per-line figure for them ("Yellow line, southbound: usually 3 min late") is a later step if wanted.
- History starts the day this ships; until 30 days have passed the 30-day view says since when.

**Where it is kept (owner, 2026-11-27: yes, on whatever is free).** A Fly volume is not free ($0.15 a GB a month, no free allowance on current plans), so it goes to **Cloudflare R2**, which the project already uses for tiles and whose free tier (10 GB stored, 1 million writes and 10 million reads a month) is thousands of times what this needs. One small JSON object per service day in a new private bucket, `caltrip-history` (not `caltrip-tiles`, which is public). The service rewrites today's object every five minutes while trains run (about 250 writes a day, 7,500 a month) and reads the last 30 when it starts. It survives the machine being replaced, which a volume would not make simpler.

**Needs the owner.** An R2 API token scoped to that one bucket (read and write objects), set as Fly secrets. The names go in the issue.

## 4. Ferries

**(owner)** "If Ferries doesn't have live data, let's keep it off for now." And, 2026-11-27: "Are the ferries not available for live data? How often are we polling it?"

**Today, checked on production at 2:10 PM on Friday 2026-11-27.**
- 511's regional feed, the one request that carries every agency, is fetched every **60 s** for positions and every **150 s** for predictions. Whatever it holds for ferries arrives with it at no extra cost.
- The service **throws the ferry entries away**: it is configured `ferry=none` (`SYSTEM_POSITIONS` in `services/live/cmd/live/main.go`), a setting taken from WP16's one recording. That recording ran at 11:17 PM, when no ferry sails. So production's "No live data right now" for ferries is a setting, not an observation.
- **Whether 511 carries live ferry data is therefore still unknown.** Nothing public settles it without a key (511's own page lists SF Bay Ferry and Golden Gate Ferry as agencies but doesn't say which are monitored).

**Measured, 2026-11-27, 2:14 to 2:23 PM Pacific** (`record-feeds` run 46075338589, 8 polls, 33 requests): **ferries do have live data.** In the regional feed, up to 6 ferry trips had positions and 14 had predictions in one poll, and every ferry route and stop id (154 and 223) matched the network file. The night recording's zeros were the hour, as suspected.

The same run, for the record: by day the regional predictions response is 2.2 MB (four times the night's, still well inside the service's 6 MB limit); Muni had 65 trains with positions, VTA 28, regional rail 6; and 86 of 441 regional-rail stop ids were not in the network file, which is worth a look (probably Capitol Corridor and ACE stops beyond the map's box).

**So (call).**
- The service's setting changes from `ferry=none` to `ferry=reported`, and ferries get marks like every other system: a dot on the ferry's line, the same freshness marks, a boat when picked (note 8).
- The Ferries switch stays, **off at first**, as the owner first asked. Nothing is hidden.
- Ferries sail mostly at commute hours; outside them the row will honestly read "No live data right now".
- The recording's trimmed polls can replace `services/live/testdata/bay/` so the devbox replay has ferries and a daytime's worth of trains.

## 5. A pane that can be put away

**(owner)** "Refine the right-hand sidebar on the map: add an option to expand/collapse it and let the map readjust accordingly."

**Today.** From 900px the pane is always open at a fixed width. The Claude Design answer for the pane (canvas "Map pane", exported to `docs/design/map-pane/`, 400px wide) isn't built yet; #190 tracks it.

**Proposed (call).**
- A control on the pane's edge collapses and expands it. The map's padding follows, so the camera Glides to keep the same place in the middle of what is now visible; the controls move with it.
- Collapsed, a picked train still needs somewhere to be: the compact "glance" the design already draws for the phone's peek, floating at the corner.
- The choice is kept on the device. The control is a real button with `aria-expanded`; when collapsed, the pane's content is out of the tab order.
- On a phone the sheet's three heights already do this; nothing changes there.

Design: part of the handoff below.

## 6. Legends inside the systems

**(owner)** "Refine the legends as expanded row cards: when I hover over a System, it expands to show its legend for the map; clicking it keeps it persisted, otherwise hover-out collapses it again."

**Today.** The pane has a Systems list of switches, and separately a train key and a station key (kept apart at the owner's earlier request).

**Proposed (call).**
- Each system is a card. Collapsed: swatch, name, count and source, and its switch. Expanded: that system's own legend, which is its lines by name and colour, the train marks that system can show (BART's are always estimated, so it shows that one and says why), and its stop marks.
- Hover expands after a short pause (150 ms *start*), so sweeping the pointer down the list doesn't make it jump; leaving collapses. A click pins it open until clicked again. The switch is its own control: using it doesn't expand or pin.
- Keyboard and touch have no hover: Enter, Space or a tap toggles, which is the same as pinning.
- Motion: the legend Arrives and Departs (Doors); nothing below it should lurch under the pointer, which is the hard part and is the designer's to solve.

**Freshness, and systems asked at different rates (owner's question, 2026-11-27).** They already differ: Caltrain's and the regional positions are fetched every 60 s, BART's stop times every 30 s, regional predictions every 150 s, and all of them stretch when keys are short. **Recommendation (call): keep one general train key, and define it in time, not in polls.** A halo means "this report is this many seconds old", capped at three minutes, whichever system it is. A system asked less often then simply shows wider halos more of the time, which is the truth about it. If the marks were scaled to each system's own rate, the same halo would mean 40 seconds on one line and 3 minutes on another, and the key would stop being readable.
- What does differ by system goes in that system's card, in words: "Positions from 511, about every minute", "Estimated from BART's stop times, every 30 seconds", and which of the marks that system can ever show.
- This needs one small thing from the service: each system's own interval in the `network` view (today it carries one number for all).
- The station key folds into Caltrain's card. So the pane ends with one general key (freshness) and six cards.

**Design: Claude Design, on the existing canvas** (call). The owner offered either a handoff or designing it here. The pane already has a canvas with every part as a component and an export pipeline into the repo (#190); adding states to it keeps one source for the pane and gets the fidelity asked for. The handoff is `docs/design/map-pane-brief.md`, which is now the one brief for the pane: the first brief's asks and these.

## 7. Retire Line; Bay is the ring of the Bay

**(owner)** "Deprecate the Line view since it's just for Caltrain. Instead, clicking the Bay resolves to the max(systems…) view as necessary for the systems enabled." And, 2026-11-27: "SF and San Jose, Oakland, Hayward, etc along that stretch. No Gilroy, Antioch side of things."

**Today.** Four shortcuts: Bay (San Francisco to San Jose, the Peninsula only), Line (to Gilroy, `/map/#line`), Area, Station.

**Decided (owner), with the details a call.**
- Three shortcuts: Bay, Area, Station. `/map/#line` keeps working and lands on Bay.
- **Bay is the ring round the Bay:** San Francisco, down the Peninsula to San Jose, and up the East Bay through Fremont and Hayward to Oakland. Not Gilroy, not Antioch, Pittsburg or Richmond. As a box, about lon −122.52 to −121.85, lat 37.30 to 37.86 *start*.
- **Within that ring, Bay fits what is switched on.** Caltrain alone frames San Francisco to San Jose; with BART on it widens to take in Oakland and Hayward; VTA alone frames San Jose. Nothing switched on can pull the frame outside the ring.
- The map opens on Bay. Gilroy, Antioch and the rest are a drag away, and the camera's outer bounds don't change.
- While the camera sits at the Bay framing, switching a system on or off re-frames with a Glide. Once the rider has moved the map, switches leave the camera alone.
- On a phone the Bay framing still starts turned so the Peninsula runs down the screen; with the East Bay in frame that turn is checked by eye and may shrink.

## 8. A picked train becomes its kind

**(owner, 2026-11-27)** "I don't see any icon on the map. Can we design a custom transition from dot to icon (Caltrain, BART, VTA, Muni Metro and ferry, etc) for the click on the dot?"

**Today.** Every train is a dot (Caltrain's with a numbered chip). A picked train gets the pulse and nothing else. No mark says what kind of vehicle it is.

**Proposed (call).**
- **Picking a dot turns it into a badge with a glyph for its kind:** a commuter train (Caltrain, regional rail), a metro train (BART), a light-rail car (VTA, Muni Metro), a boat (ferries). The badge is in the system's colour, about 28px, with the picked pulse round it.
- **The move:** the dot grows into the badge (Arrive: it brakes to its size), and the glyph is there as it lands. Closing the pick is the reverse (Depart). Nothing bounces. Reduced motion: the badge replaces the dot at once.
- The glyphs are original drawings of vehicles, told apart by shape, not colour. **They are not agency logos**: no "ba" roundel, no Muni worm.
- Only one train is picked at a time, so the badge can be a single element over the map; the other hundreds stay GPU dots.
- The same glyphs head each system's card in the pane and the hover card (note 3), so a kind is drawn one way everywhere.
- Caltrain's picked train keeps its numbered chip beside the badge.

Design: part of the handoff below.

## How it splits

Each is one thread and one PR; the brief is the issue.

| Package | Notes | Touches | Waits for |
| --- | --- | --- | --- |
| **WP21, A.** The Bay ring, ferries, trains on their own lines | 7, 4, 2, and #200 first | `apps/web/src/baymap`, one service setting, the replay recording | nothing |
| **WP22, B.** Stops by rank | 1 | `tools/map`, `network.json`, `baymap/style.ts`, `labels.ts` | nothing |
| **WP23, C.** The pane | 5, 6, 8, and building #190's design | `baymap/sheets.tsx`, the island, kit, each system's interval from the service | WP21; Claude Design's answer to the brief |
| **WP24, D.** Train card and timeliness | 3 | `services/live` (history in R2), `baymap` (the card) | WP21; the R2 bucket and token |

## Decisions

Settled by the owner on 2026-11-27:

- **Note 7:** Bay is the ring (San Francisco, San Jose, Hayward, Oakland), never Gilroy or Antioch.
- **Note 3:** history goes ahead, on free storage: Cloudflare R2, since a Fly volume isn't free.
- **Note 4:** the daytime recording was run; ferries have live data and get marks, with their switch off at first.

Still the owner's to do:

1. **Note 3:** create the `caltrip-history` bucket and its token, and set the Fly secrets WP24 names.
2. **Note 6:** WP23 is written to one general freshness key plus six system cards; say on its issue if that is wrong before the brief goes to Claude Design.
