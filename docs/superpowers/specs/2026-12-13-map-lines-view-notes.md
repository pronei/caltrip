# The owner's rulings of 2026-12-10 and 12-13: the map's lists become a view, Lines

Date: 2026-12-13. Status: the owner's rulings from one design session, each set against what `main` does today (`d6536e4`), with what follows from it. Cut into three new packages (WP30 to WP32, #268 to #270), one withdrawn (WP26) and one changed line (WP25); the briefs are in [`docs/roadmap/`](../../roadmap/). Nothing here is built yet.

Lines marked **(owner)** are the owner's words. Lines marked **(call)** are the author's and open to correction; a thread builds a call as written and says so in its handoff. Values marked *start* are starting points.

**A canvas was asked for before anything is built** (owner, 2026-12-13), with [`docs/design/lines-view-brief.md`](../../design/lines-view-brief.md), and it is drawn: "Map: Lines", exported the same day into [`docs/design/lines-view/`](../../design/lines-view/README.md). Its board 29 says which calls below it kept and which it changed (a connecting station further than 250 m from its partner is a tie, not one mark; which names show at the Lines size; the strip is a new list); where it and these notes differ the canvas wins, and the three briefs list each change. Two rough sketches were shown in the session and are not kept; the pictures that are kept are a layout tool's drafts, in [`docs/design/lines-view/`](../../design/lines-view/spike/README.md).

## 1. From a reordered pane to a view of its own

**(owner, 2026-12-10)** "The first thing should be the toggles (On the map) followed by Caltrain trains now. When multiple systems are switched on, they go into a tab like (Bay, Area, Station) wherein picking one switches to show the trains for that system." And: "Let the above unified trains list (with tabs) be collapsed by default and followed by a similar stations (collapsed) heading that contains the stations in that system."

Asked whether that replaces WP26's rulings: **(owner, 2026-12-10)** "Can we keep trains and stations under the same tab? Let's prefer WP26 if the design for it was already established."

Then, having seen the tabs sketched: **(owner, 2026-12-13)** "Redesign it such that it follow the ethos of how metro maps are usually made - just a line with stops and the lines overlap/intersect where there are connecting stations - can this be extended across all the current transit systems? It would also make it easier to visualize the trains/units of transport across stations and give a unified way to select either train or station from the lines?" And: "let there still be filters for turning on/off lines in each system, grouped by system."

Asked where it lives, in the pane or as a view of the map: **(owner, 2026-12-13)** "A map view (but don't have openstreetmap behind it?)"

**Today.**
- The Bay pane (`apps/web/src/baymap/bay.tsx`) runs: the picked train's card, "Caltrain trains now", "On the map" (the six system cards and Roads), then the stations. Only Caltrain's trains are buttons; every other system's are dots a pointer can pick (#236).
- WP26 (#236, not started) was to put another system's trains and stations inside that system's card, one line at a time, only while that system is on alone (the owner's rulings of 12-06 and 12-07; boards 87 to 90 of the Map pane canvas).
- The map has three views, Bay, Area and Station, as shortcuts (`camera.ts` › `Shortcut`); Station already has no basemap (the kit's PlatformPlan).
- `/map/network.json` carries each line's stops in order and, for each station, the lines that stop there and the systems to change to (`baymap/server.ts` › `PageLine.stops`, `PageStation.on`, `PageStation.change`). The live `network` view gives every train its line and its previous and next stop with their times (`NetworkVehicle.prev`, `.next`). So a train can be placed between two stops of a drawn line with no geography.

**So.**
- **The lists become a fourth view, Lines (call: its name)**: every line as a stroke with its stops, joined where a rider can change, trains sitting on the lines, a train or a station picked from the same picture. It is a view of the map, beside Bay, Area and Station, at `/map/lines/` (call).
- **Nothing is drawn behind it.** No tiles, no streets, no "© OpenStreetMap contributors" line on this view.
- **The tabs of 12-10 are not built.** The 13th's redesign replaced them. What stands from 12-10: **On the map comes first** in the pane (under a picked train's card, which stays on top so a pick is seen: call), and the drawn parts of WP26 are kept wherever they still apply (section 6).
- **WP26 is withdrawn.** Its rulings that the lists live inside a system's card, and only with that system on alone, are replaced: the Lines view shows every system that is switched on, at once. #236's ask, that other systems' trains can be reached without a pointer, is met by the Lines view's strip (section 6).
- **(call) The Bay pane otherwise stays as it is**: Caltrain's trains list and the stations list are not folded away or tabbed. It gains one link, "Every line, stop by stop", to the Lines view.

## 2. The picture

**(call), all of it; the owner asked for "the ethos of how metro maps are usually made" and left the rest.** Read against what dense networks do now: Seoul's 2023 map (about 624 stations on 23 lines: eight directions only, the circle line a true circle that anchors the rest, a transfer station drawn as one mark showing each line that stops there, colours a colour-blind rider can tell apart) and New York's of April 2025 (back to a diagram after 46 years: bold straight strokes, one for each service, names kept level).

- **Eight directions.** Every run is level, upright or at 45°. Stops are evenly spaced along a run, not by distance.
- **Caltrain is the spine**: one straight upright stroke, San Francisco at the top, Gilroy at the bottom, in `ink`. BART's run under the Bay crosses above it, the East Bay runs down the right, VTA crosses at the bottom. **North is not up**: the Bay is turned about 40° clockwise, as the phone's Bay framing already turns it 30° so the Peninsula runs down the screen. The Compass has nothing to say on this view and isn't shown.
- **The Bay itself is the one cue from geography**: a quiet `water` shape drawn by hand as part of the layout, never from the tiles.
- **One stroke for each line**, in the agency's own colour (its system's token where the agency publishes none), side by side where lines share track, in an order that doesn't cross. With every system on the picture is in the lines' own colours: the one-colour-per-system rule of the geographic map is for a map where strokes overlap streets; here nothing is behind them.
- **A stop** is a dot on its line: `surface` in a ring of the theme's ink, as a solo system's stops are on the map (`soloStops.ts`). Where lines of one system stop together, their dots join into one bar across them, as Powell reads across J, K, L, M and N today. **A connecting station is one mark across both systems' lines**, and its name is said once.
- **A connection is drawn only where the data has one**: two stations share a mark only if each one's `change` (the network file's rule for a place to change) names the other's system.
- **Names are level**, to the side of the mark that has room, in the sans face; a name never crosses a stroke.
- **Colour never carries a line alone**: each line's name is written along it, and a pressed or turned-over control never puts a word on a line's colour.

## 3. How the layout is made

**(owner, 2026-12-13)** "What would be the best way to draw the layout? search for the latest in metro maps across the world that have dense transit systems..." Then, to trying a tool on the network file: "Yes, try it".

**Tried.** [LOOM](https://github.com/ad-freiburg/loom) (University of Freiburg, GPL-3.0) takes a network and gives an eight-direction layout with parallel lines ordered so they rarely cross. It ran on the committed network file through a small converter. The result, the commands and four pictures are in [`docs/design/lines-view/`](../../design/lines-view/spike/README.md).

- It gives a usable first draft in seconds: shared track found and bundled, connecting stations as one mark, every stop of every system placed.
- It does not give the picture of section 2. Alone it keeps geographic scale, so San Francisco is a knot; the readable drafts needed the Bay turned and the stations spread by a step that isn't LOOM's. Caltrain comes out bent, ferries tangled, Capitol Corridor with a loop, and it places no names.

**So (call).**
- **The layout is one hand-kept file**, committed, and it is where the picture is decided. It starts from LOOM's draft and is tuned by hand: Caltrain straightened, Market Street held level, Millbrae untangled, ferries and regional rail redrawn.
- **LOOM is used once and is not a dependency.** Its draft is kept as data; the tool is in no build, no workflow and no `package.json`.
- **A check keeps the file honest.** `pnpm check` fails when the network file has a station or a line the layout doesn't place, or the layout places one the network file no longer has, and names it. The weekly refresh already opens its PR as a draft when the check fails (`.github/workflows/network-refresh.yml`), so a new stop waits there until someone places it. Nothing is placed automatically.

## 4. Dense trunks, Muni and the ferries

The network file has 297 stations on 31 lines: Caltrain 30, BART 50, VTA 59, Muni 124, ferries 15, regional rail 19. Muni is the hard one: six lines, five of them in one tunnel beside BART's, and most of its stops on the street.

**(owner, 2026-12-13)** "How can this be mitigated?"

**So (call).** Three sizes of the same drawing, as New York's live map (2020) does it: one trunk stroke for a shared corridor from far away, its lines side by side closer in.

| Size | Lines | Stops named |
| --- | --- | --- |
| Whole network | Lines of one system that share a run are **one trunk stroke** in the system's colour, with the lines' names beside it ("J K L M N") | Rank 0, ends of lines, connecting stations |
| Lines (the size it opens at) | Every line its own stroke | Rank 0 and 1; the rest are ticks |
| Every stop | The same, larger | All |

- The rank is the network file's (`PageStation.rank`, WP22), so a stop is named on the diagram when it would be on the map.
- **With one system on**, the whole network size draws its lines apart too: there is room.
- **Ferries** are thin dashed strokes across the water shape from their terminals, drawn by hand, each named at its far end. Nine of the twelve routes have two stops. Off at first, as now.
- **Switching lines off** (section 7) thins a trunk directly.

## 5. The phone

**(owner, 2026-12-13)** "can mobile have a different layout or another way to mitigate this?"

**So (call).** One layout for every screen: a second, hand-tuned one would double the upkeep and drift from the first.

- The drawing is taller than wide, because Caltrain runs down it. A phone opens it at the Lines size, placed on the picked train or station if there is one, otherwise at San Francisco, and it scrolls both ways.
- **Moving it is the page's own scrolling**, not a gesture library: a finger, a wheel, a trackpad, arrow keys and a screen reader's scroll all work, and it works without script. Changing size is the zoom buttons, a pinch, or ctrl and the wheel, stepping between the three sizes and keeping the point under the fingers where it was.
- **One line as a strip in the sheet** (section 6) is the phone's way to read a line without panning: Seoul redrew exactly these single-line maps in 2025.

## 6. One line, stop by stop: the strip

The diagram's marks are for a pointer. A keyboard or a screen reader needs the trains and stations in reading order, as the map's canvas says today ("Every train and station is also in the list after the map"). Told that a plain list therefore stays underneath: **(owner, 2026-12-13)** "okay".

**So (call).** In the Lines view the pane (the sheet, on a phone) holds, under the picked card and On the map, **one line at a time as a strip**, in place of "Caltrain trains now" and the stations list:

- A real `<select>` labelled "Line", its options the lines of the systems switched on, grouped by system. Caltrain is chosen at first, or the line of what is picked. Choosing a line's stroke or its name on the diagram chooses it here.
- Under it the line's heading ("Green line · 10 trains") and its stops in order down a stroke of the line's colour. **A train sits between the two stops it is between**, or on the stop it is standing at, and says which way it is going.
- **Every train is a real button** (`aria-pressed`): Caltrain's rows as they are today; another system's as WP26 worded them, the kind's icon, where it is and how that is known, every word from `words.ts` › `otherTrainParts`. Choosing one picks the train exactly as its dot on the map does. This is what closes #236.
- **Every stop is a real button or link.** A Caltrain stop is the link to its Area it is today. Another system's stop picks the station (`?stop=<system>:<id>`, WP25's grammar). Where a stop is on other lines, those lines are Chips after its name, and each switches the strip to that line with the same stop in view and in focus; the systems to change to stay as words.
- Focus on a row rings its mark on the diagram and brings it into view.

**What is kept from WP26's drawn design**: the Chip (boards 83, 85 and 86, WP29), `lineLabel` (a chip says the line's name as riders say it; the owner's ruling of 12-08), a train's row and a stop with its other lines as chips (board 90). **What isn't built**: a system's card holding its lists (boards 87 and 88), and Caltrain's card holding its own (board 89).

## 7. Switching lines on and off

**(owner, 2026-12-13)** "let there still be filters for turning on/off lines in each system, grouped by system." And: "Per-line filters should be in sync with the global switches for the system."

**Today.** One switch for each system, kept on the device (`localStorage`, `caltrip.mapSystems`). Nothing switches one line.

**So.**
- **Each system's card lists its lines as Chips**, pressed when drawn, for a system with more than one line. They take the place of the card's "Lines" key, which listed the same lines.
- **One state for both pictures.** A line switched off is not drawn on the Lines view or on the geographic map, nor are its trains, nor a station only it serves.
- **(call) How the two switches agree.** A system's switch turns every line of it on or off. Its last line switched off switches the system off. One line switched on while the system is off switches the system on, with that line alone. Switched back on by its own switch, a system gets every line. With some lines off the card says so before its trains ("3 of 6 lines · 31 trains"), and the trains counted are the drawn lines'.
- **(call) Kept on the device** beside the systems, as the lines switched off (`caltrip.mapLines`), so a line the data gains later starts on. Never in the address.
- **(call)** "Show the usual systems" also puts every line back. The phone's Systems button counts systems, as now.

## 8. What this changes elsewhere

- **WP26 (#236)**: withdrawn. Its brief stays in the repo, marked. #236 is closed by WP31.
- **WP25 (#232)**: one line changes. Its keyboard's way in was the stations list of the one system on (`pane/SystemStations.tsx`); the Lines view's strip is a second way in, for every system at once. Whichever of WP25 and WP31 merges second wires the pick to the other's. The rest of WP25 stands.
- **WP27 (#247)**: unchanged. Its Systems button opens the sheet at "On the map", which is now nearer the top.
- **WP29**: unchanged, and needed sooner: the Chip is used by WP31 and WP32.
- **The map's label** ("Every train and station is also in the list after the map") becomes true for every system only on the Lines view; on Bay it stays true of Caltrain, and the new link says where the rest are.

## Open, for the owner

1. ~~Whether a canvas is drawn first.~~ **Settled, 2026-12-13: it is.** The design brief asks for the diagram's parts, a skeleton of where everything goes, the strip, the view and the line switches, and puts points 2 to 5 below to the designer as well.
2. **The name and its place**: "Lines", second of four ("Bay, Lines, Area, Station").
3. **North not up**, and no compass on this view.
4. **Lines' own colours with every system on**, where the geographic map uses one colour for each system.
5. **The strip's line chooser as a plain select**, where a design pass may prefer something drawn.

## Sources

- Seoul: [Korea JoongAng Daily, 2023-09-14](https://www.koreajoongangdaily.com/news/2023-09-14/national/socialAffairs/Muchmaligned-map-of-Seouls-subway-to-get-first-revamp-in-four-decades/1869419); [Korea Times, 2025-04-18](https://www.koreatimes.co.kr/lifestyle/travel-food/20250418/after-40-years-seouls-individual-subway-line-maps-finally-get-a-redesign) (the single-line maps)
- New York: [MTA, 2025-04-02](https://www.mta.info/press-release/mta-unveils-first-fully-redesigned-subway-map-half-century); [Fast Company on the live map, 2020](https://www.fastcompany.com/90566212/nycs-new-subway-tool-settles-the-biggest-debate-in-maps)
- LOOM: [its README](https://github.com/ad-freiburg/loom); Bast, Brosi and Storandt, "Metro Maps on Octilinear Grid Graphs", EuroVis 2020
- [A Survey on Transit Map Layout](https://www.ac.tuwien.ac.at/files/pub/metromapsurvey-2020.pdf) (Wu, Niedermann, Takahashi, Roberts, Nöllenburg, 2020)
