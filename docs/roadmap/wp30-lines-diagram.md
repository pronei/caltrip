# WP30 Map: Lines, the Bay's six systems as one diagram

Labels: `map`, `screen`, `data`, `a11y`. Branch: `thread/lines-diagram` from `main`. Agent: any; most of the work is placing 297 stations well, so one that can look at what it draws. Issue: #268.

You are one thread drawing the Bay's rail and ferries the way a metro map is drawn: every line a stroke with its stops, joined where a rider can change, nothing behind it. It is a fourth view of the map, Lines, at `/map/lines/`, beside Bay, Area and Station. This package ships the picture: the layout, the drawing, the page and its link. It works without script. Trains, picking and the strip are WP31 (#269); switching single lines is WP32 (#270). Read `CLAUDE.md` (Component rules, Motion, Data honesty), `docs/map.md` (Pages and shortcuts, Systems, Stations by rank, First paint, Performance budget), `docs/data.md` › Network, and the design: [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../superpowers/specs/2026-12-13-map-lines-view-notes.md), sections 1 to 4. Lines marked (call) there are built as written and named in your handoff.

**The design is drawn**: the canvas "Map: Lines", exported 2026-12-13 into [`docs/design/lines-view/`](../design/lines-view/README.md). Yours are boards 23 and 24 (the diagram's parts in both themes: strokes and their widths at each size, stops, connecting stations, trunks, ferries, regional rail, colour), board 25 (the skeleton), boards 4 to 12 (the view at 1440), boards 13, 14, 21 and 22 (at 390), and board 29 (the spec: rulings, measurements at each size, motion, keyboard order, what a screen reader hears). Build to them and list every difference in your handoff. The skeleton's markup is where the layout starts: in `source/Skeleton.dc.html` each of 269 marks carries `data-id` (the network file's station id), `data-col` and `data-row` on a grid of 170 × 180 cells, a joined mark lists its members' cells in `data-cells`, and each line's path carries `data-line`. Its side panel lists eight places that could not be placed well; your handoff starts from that list. [`lines-and-stops.md`](../design/lines-view/lines-and-stops.md) is every line's stops in order, and [a layout tool's drafts](../design/lines-view/spike/README.md) are kept for what the skeleton doesn't place.

**Where the canvas and the text below differ, the canvas wins.** It changed these (board 29, "what changed, and why"):

- **Joins.** Stations under 250 m apart are one mark with the name once (15 on the skeleton). Further apart they are a **tie**: two marks, each with its own name, and a short hollow link, drawn only where the data says a rider can change (6 on the skeleton; 22nd Street, Bayshore, the Ferry Terminal and Great America are four of them). The layout holds both, and the check's rule for a join holds for a tie.
- **Names at each size.** Whole network: ends of lines, connecting stations and rank 0 of Caltrain, BART and regional rail. Lines: also rank 1 of Caltrain, BART, regional rail and the ferries; Muni's and VTA's other stops are ticks, with a count beside each run ("11 stops"). Every stop: all of them.
- **Sizes.** Cells of 4, 8 and 16 px: the drawing is 680 × 720, 1360 × 1440 and 2720 × 2880. It opens at Lines with San Francisco at the top, on a phone too.
- **Colour.** Every line keeps its own colour whatever is switched on, inside a 1 px casing of the theme's ink; Caltrain is the ink and the heaviest stroke; regional rail has a hollow core; a ferry route is thin, dashed and its system's colour. Where a line is named its system's word comes first ("BART Blue", "VTA Blue", "Muni N"), and each end of a line carries an end chip. No patterns.
- **A trunk** is drawn at Whole network only, where two or more of a system's lines share track, with the lines' names along the stroke where it runs alone. With one system on, its lines are drawn apart there too.
- **Motion.** Changing size is a Glide (`--ct-dur-stop`) about the point under the pointer or the region's middle; names that appear Arrive after it and names that leave Depart before it; under reduced motion the size swaps at once.
- **The link from Bay** sits under "Caltrain trains now" (board 27, the pane's order), not after the stations.
- **The keyboard** (board 29): the region is one tab stop, the arrow keys scroll it, and `+` and `-` step the size. (call) A Caltrain stop stays a link to its Area: in the tab order without script, where nothing else reaches it, and `tabindex="-1"` once script runs and WP31's strip is the keyboard's way to every mark.

Three things the canvas leaves to the owner (board 29, "For the owner") are built as it draws them until the owner says otherwise: the feed's names as listed ("Sfo", "Oak", "19TH St Oakland"), with no table of new names; the twelve Muni stops that are on no line's list left undrawn, so the layout names them as left out with the reason, and the check holds that list to exactly the stations no line stops at; and the uneven top of Caltrain's spine. The canvas lists LineDiagram under "New for the kit"; (call) it is built here, in `apps/web/src/baymap/lines/`, because it is drawn from the layout and the page's network and one page uses it.

**Depends on:** nothing unmerged. **Runs beside** WP29 (#241, #239, #243) and WP27 (#247); all three touch `islands/BayMap.tsx`, you only where the shortcuts are listed and the mode is chosen. Whoever merges second rebases.

## What to build

1. **The layout file**, hand-kept and committed: the one place the picture is decided. `packages/data/diagram/layout.json`, with its types and a loader exported as `@caltrip/data/diagram` (call: the path). Its shape is yours; it must hold:
   - a grid cell for every station in `packages/data/generated/network.json` that a line stops at, by the network file's id (285 of 297 this week), and the list of those left out, each with its reason;
   - **joins**: the stations of different systems drawn as one mark (Millbrae's Caltrain and BART stations, Powell's BART and Muni), and **ties**: the pairs too far apart for one mark, drawn as two with a link (22nd Street and Third Street & 23rd St);
   - each line's path through its stops in the network file's order, with any bend between two stops;
   - where lines share a run, their order across it;
   - for each station, the side its name sits on;
   - the water shape.
   Start from the canvas's skeleton for every station it places, and from `docs/design/lines-view/draft/six-systems.json` for the rest: a one-off script of yours reads both into your shape (commit the script beside the drafts, not in a build). Then tune by hand to the skeleton and the notes' section 2: Caltrain one straight upright stroke with San Francisco at the top; Market Street level; BART under the Bay above Caltrain's end, the East Bay down the right, VTA across the bottom; Millbrae and SFO untangled; ferries as thin spokes across the water from their terminals; ACE and Capitol Corridor redrawn (the draft's loop near Fremont is a fault). LOOM is not installed, run or added to anything.
2. **Its rules, as a check** in `tools/map/check-assets.mjs` (so `pnpm check` runs it, with no network) and unit tests beside the loader:
   - every line of the network file and every station a line stops at is placed once, the stations left out are exactly those no line stops at, and nothing is placed that the network file doesn't have; the message names each id and says how to place it;
   - every run is level, upright or at 45°;
   - no two marks share a cell, and no stroke passes through a station it doesn't stop at;
   - a line meets its stops in the network file's order;
   - **a join or a tie is allowed only where the data has a connection**: each joined or tied station's systems-to-change-to (`baymap/server.ts` › `changesOf`) names the other's system, and each is the other system's nearest station to it. Nothing here invents a place to change.
   The weekly refresh opens its PR as a draft when the check fails (`.github/workflows/network-refresh.yml`); say in `tools/map/README.md` what to do then.
3. **The drawing** (`apps/web/src/baymap/lines/Diagram.tsx` and what it needs, new): an SVG rendered on the server from the layout and the page network, in the page's HTML.
   - **Strokes:** one for each line in the agency's own colour (`network.ts` › `swatchColor`: its system's token where it publishes none), Caltrain in `ink` and heavier; side by side where they share a run, joined at bends without crossing; ferries dashed. Each line's name is written along it at least once.
   - **Stops:** a dot on its line, `surface` in a ring of the theme's ink (as `soloStops.ts` draws a solo system's); lines of one system stopping together make one bar across them; a join is one mark across both systems' lines.
   - **Names:** level, in the sans face, on the side the layout gives; a join's name once. A test estimates each name's box from its length and fails where two overlap or one crosses a stroke, at each of the three sizes.
   - **Three sizes** (the notes' section 4), one drawing: `data-size="network | lines | stops"` on its root, and CSS shows what each size shows. At `network`, lines of one system that share a run are one trunk stroke in the system's colour with the lines' names along it, and only ends of lines, joins and rank 0 of Caltrain, BART and regional rail are named; at `lines`, every line its own stroke, rank 1 of Caltrain, BART, regional rail and the ferries named too, and Muni's and VTA's other stops ticks with a count beside each run; at `stops`, everything named. The cells are 4, 8 and 16 px (board 29, Measurements at each size). With one system on, `network` draws its lines apart too. The rank is `PageStation.rank`.
   - **The water:** one quiet `water` shape. No tiles, and no "© OpenStreetMap contributors" line on this view.
   - **Both themes** from tokens; every name and every line's name 4.5:1 on its ground; no word on a line's colour.
4. **The view.** `Shortcut` gains `"lines"` (`baymap/camera.ts`: `shortcutPath`, `parsePath`, the title), its page is `apps/web/src/pages/map/lines.astro` (63 static pages now; a test holds that no station's id is `lines`), and the shortcut control becomes four links, "Bay, Lines, Area, Station", inside the kit SegmentedControl's four (call: the order; give the control's new measure in the handoff and check it at 390px). Lines is a mode of the island like the others (`baymap/modes.ts`, an entry of its own in `islands/`), switched in place with `history.replaceState`; `?train` is kept.
   - **It scrolls.** The drawing sits in a region that scrolls both ways (`tabindex="0"`, named "Diagram of Bay Area rail lines and ferries. It scrolls. Every line is also listed after it, stop by stop." until WP31, then as WP31 words it). Without script it is drawn at `lines` and is a picture a rider can scroll.
   - **Size:** the map's own "Zoom in" and "Zoom out" step the three sizes, keeping the middle of the region where it was; at either end the button is `aria-disabled` with the reason in words. The Compass and "Show where I am" aren't shown on this view.
   - **Systems:** the switches that exist today (`baymap/systems.ts`) show and hide each system's strokes, stops and names; a join left with one system becomes that system's stop. On the server the usual four are drawn.
   - **The pane** is the Bay's, unchanged, in this package. WP31 replaces its lists.
   - **A Caltrain stop is a link** to its Area (`shortcutPath("area", id)`), with a 44px target, so the picture is useful without script. No other mark does anything yet.
5. **Script.** `/map/lines/`'s first script holds only its own mode, under the 70 KB cap (`pnpm check`). The controller (MapLibre) is fetched when a rider first leaves Lines for Bay, Area or Station, not at hydration (call). If the island's shape makes that more than a day's work, load it as the other pages do and say so in the handoff with the figure. `/map/`, the Area and the Station pages grow by no more than 500 B each; the layout file is never in an island bundle.
6. **Bay says where the rest is.** One link in the Bay pane, under "Caltrain trains now" (board 27): "Every line, stop by stop" to `/map/lines/`.

## Rules that hold

- Real elements; nothing focusable that isn't visible; touch targets 44px.
- Every stop, line, name and connection is the network file's. The layout decides only where things sit.
- Motion is board 29's table: changing size is a Glide about the point under the pointer or the region's middle, names Arrive after it and Depart before it, and under reduced motion the size swaps at once. Nothing loops.
- No agency's logo or wordmark.

## You own

- `packages/data/diagram/**` (new) and its export in `packages/data/package.json`; `docs/data.md` › a new section, Diagram
- `tools/map/check-assets.mjs` (the layout's check), `tools/map/README.md`
- `apps/web/src/baymap/lines/**` (new), `baymap/modes.ts`, `baymap/camera.ts` (the fourth shortcut), a few lines of `islands/BayMap.tsx`, `islands/BayMapLines.tsx` (new), `pages/map/lines.astro` (new), `bay.tsx` (the one link), and their tests
- `apps/web/e2e/map-lines.spec.ts` (new), the cases in `e2e/map-shortcuts.spec.ts` and `e2e/map-modes.spec.ts` the fourth view changes; `/map/lines/` added to `apps/web/scripts/qa-browser.mjs`'s routes
- `docs/design/lines-view/` (your import script), `docs/map.md`, `docs/handoff/lines-diagram.md`

## Milestones (one commit each, one PR at the end)

1. The layout's shape, its loader, the import from the draft, and the check, with the draft's places still untuned.
2. The layout tuned by hand, with a picture of it in the PR.
3. The drawing at the three sizes, both themes, with its tests.
4. The view: the page, the fourth shortcut, scrolling, size, systems, the link from Bay.
5. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green; the layout's check fails, naming the id, when a station is taken out of the layout or one is added that the network file lacks (a unit test does both).
- [ ] Unit tests pin: every run in one of eight directions; no shared cell; lines meet their stops in order; no join without a connection in the data; no two names overlapping at any size; with each system on alone, no line drawn on another.
- [ ] Caltrain is one straight stroke of 30 stops, San Francisco first; every connecting station the Bay pane's station list names ("Change for BART" and the rest) is a join on the diagram.
- [ ] Browser tests at 1440×900 and 390×844, both themes: `/map/lines/` draws with no request for tiles and no attribution line; the four shortcuts go where they say and mark the one shown; zoom steps network, lines, stops and back, and the end buttons say why they do nothing; switching BART off removes its strokes and leaves Millbrae a Caltrain stop; a Caltrain stop's link opens its Area; the region scrolls by the keyboard.
- [ ] `pnpm qa:browser` green with `/map/lines/` in its routes, `--no-js` too: without script the diagram is there at the lines size and its Caltrain links work.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes at each of the three sizes.
- [ ] First script, gzip, before and after, for `/map/`, an Area page, a Station page and `/map/lines/`, in the PR.
- [ ] Checked on the PR's Pages preview on a phone: the diagram scrolls both ways under a finger and the page behind it doesn't.
- [ ] `docs/map.md` has Lines in Pages and shortcuts and a section of its own; `docs/data.md` says what the layout file is, who keeps it and what to do when the check fails; `docs/handoff/lines-diagram.md` from the template, with the diagram at each size in both themes at 1440 and 390, every (call) it built, and every place the tuned layout still reads badly.

PR titled "map: Lines, the Bay's six systems as one diagram", closing #268. Don't republish the Design System.
