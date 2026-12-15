# Handoff — `lines-diagram` (WP30, #268)

Written at the end of the Lines run (2026-12-14), which built WP30, WP32 and WP31 on one branch for one pull request; its draft description is [`lines-run.md`](lines-run.md). This is WP30's part: the hand-kept layout and its check, the drawing at three sizes, and the fourth view at `/map/lines/`. The brief is [`docs/roadmap/wp30-lines-diagram.md`](../roadmap/wp30-lines-diagram.md); the design is boards 4 to 14, 21 to 25 and 29 of "Map: Lines" (`docs/design/lines-view/`).

## Shipped

- **The layout** (`packages/data/diagram/layout.json`, typed and loaded by `packages/data/diagram/index.ts`, exported as `@caltrip/data/diagram`): a 170 × 180 grid; 285 stations placed by the network file's id, each with its name's side; 12 Muni stops omitted, each with its reason; 15 joins and 4 ties; 31 lines, each its stops in the network file's order with bend cells between; the bundles' lane orders; the water. Started from the skeleton's 269 marks (`source/Skeleton.dc.html`) and the six-system draft for the rest, by the one-off `docs/design/lines-view/import-layout.mjs` (in no build), then tuned by hand. `docs/data.md` › Diagram says what it is, who keeps it and what to do when its check fails.
- **The check** (`packages/data/diagram/check.mjs`, run by `tools/map/check-assets.mjs` and so by `pnpm check`, with no network; `tools/map/README.md` says what to do when the weekly refresh's draft PR fails on it): every line and every station a line stops at placed once, `omitted` exactly the stations on no line, nothing the network file lacks, each message naming the id; every run level, upright or 45°; no shared cell; no stroke through a station it doesn't stop at; stops in order; a join or tie only where each side's change list names the other's system and each is the other's nearest.
- **The drawing** (`apps/web/src/baymap/lines/`: `model.ts` › `buildDiagram`, `Diagram.tsx`, `Diagram.module.css`, `names.ts`, `labels.ts`, `marks.ts`, `server.ts` › `diagramModel`): one SVG at three sizes by `data-size` (network 680 × 720, lines 1360 × 1440, stops 2720 × 2880); every line in its own colour inside a 1px ink casing, Caltrain in ink and heaviest, regional rail with a hollow core, ferries thin and dashed; trunks at the whole-network size with the drawn lines' names; names level, sans, on the layout's side; counts beside runs of street stops at the lines size; end chips; the water. Everything follows which lines are drawn.
- **The view** (`baymap/lines/lines.tsx`, `islands/BayMapLines.tsx`, `pages/map/lines.astro`, `pages/map/diagram.json.ts`, `baymap/camera.ts`, `baymap/modes.ts`, a few lines of `islands/BayMap.tsx`): `/map/lines/`, the fourth shortcut, a scrolling region of one tab stop, "Zoom in" / "Zoom out" and `+` / `-` stepping the sizes with the ends' reasons in words, the Bay pane's switches, and "Every line, stop by stop" in the Bay pane under Caltrain trains now. The drawing is in the page's HTML; the layout is in no script. MapLibre loads only when a rider leaves Lines.
- **Tests:** `packages/data/test/diagram.test.ts`; `apps/web/src/baymap/lines/{model,names,labels,Diagram,lines,live}.test.ts(x)`; `camera.test.ts`, `modes.test.ts`; `e2e/map-lines.spec.ts`, and the four-shortcut cases of `e2e/map-shortcuts.spec.ts` and `e2e/map-modes.spec.ts`; `/map/lines/` in `scripts/qa-browser.mjs`'s routes.
- **Pictures** (`docs/handoff/lines-diagram/`, the e2e build on its fixture network at 11:43 AM on Nov 26; the trains are WP31's): each size in both themes at 1440 × 900 and 390 × 844, `lines-<w>-<theme>.png` (as the page opens), `network-<w>-<theme>.png`, `stops-<w>-<theme>.png` (the middle kept by the step) and `stops-sf-<w>-<theme>.png` (scrolled to San Francisco, as board 12).

## (call)s built

- The view's name, Lines, and its address, `/map/lines/` (notes §1).
- The Bay pane otherwise as it was: its one new link, "Every line, stop by stop", under Caltrain trains now (board 27's order, WP32's).
- The whole of notes §2 (eight directions, Caltrain the spine, the Bay the one cue from geography, a stroke for each line in its own colour, joins only where the data has a connection, level names, colour never alone).
- §3: one hand-kept layout file, LOOM used once and in nothing, a check that keeps the file honest.
- §4: three sizes of one drawing, trunks at the whole network, one system on drawn apart.
- §5: one layout for every screen; moving it is the page's own scrolling.
- The shortcuts' order, Bay, Lines, Area, Station, as built here. Since the owner's review of 2026-12-15 it is Lines, Bay, Area, Station (Bay beside Area, which zooming in on Bay leads to; [`lines-owner-review.md`](lines-owner-review.md), point 1).
- The layout's path, `@caltrip/data/diagram`.
- LineDiagram is built in `apps/web/src/baymap/lines/`, not the kit.
- A Caltrain stop stays a link to its Area: in the tab order without script, `tabindex="-1"` once script runs.
- The controller (MapLibre) is fetched when a rider first leaves Lines, not at hydration; the fallback (loading it as the other pages do) was not needed.
- The three things board 29 leaves to the owner, built as drawn: the feed's names as listed ("Sfo", "Oak", "19TH St Oakland"); the twelve Muni stops on no line's list left undrawn, named in `omitted` with the reason; the uneven top of Caltrain's spine.

## The skeleton's eight places, after tuning

From the skeleton's side panel, "What could not be placed well, and why":

1. **The top of Caltrain's spine is uneven.** Still uneven, as the owner's question leaves it: San Francisco to 22nd Street is shorter than 22nd Street to Bayshore, which holds the T's loop beside it.
2. **The T's Bayview loop.** Fixed at every stop: the loop has the rows it needed, its names sit about 21px apart and none overlaps the tie to 22nd Street (`stops-sf-1440-*.png`). "Third Street & 23rd St", the tie's own name, sits close above "Third Street & Marin St"; they don't touch.
3. **"San Francisco" floats.** Better, not fixed: its name now sits right of its mark, under Muni's N, but at every stop it heads the T's column of names and can read as the T's first stop.
4. **South-west San Francisco.** Still the most crowded part at every stop: the J's Church Street stops are named on the left in a column, and "San Jose Ave & Randall St", "… & Santa Rosa Ave", "… & Santa Ynez Ave" and "San Jose Ave & Ocean Ave" stack tight above Glen Park. No two overlap (the names test), but it reads as a list, not a map.
5. **MacArthur and West Oakland with rail on.** The names test holds no overlap and no name across a stroke with every system on at each size; not looked at by eye in a picture here (the pictures have the usual four on).
6. **Great America and Lick Mill.** A tie now (`vta:ps-lick`, `rail:great-america`); the names test holds them clear at each size with rail on. Not in a picture here.
7. **Twelve Muni stops are not placed.** As the canvas leaves it: `omitted` names each with its reason, and the check holds the list to exactly the stations on no line. A data issue, for the network file's owner.
8. **Names that read badly are the feed's.** Used as listed ("Sfo", "Oak", "19TH St Oakland", "Angel Island-No Service to Tiburon", and the stations named "… Station" or "… BART"). The owner's question.

## Deviations from the spec

- **Ties: 4, not the skeleton's 6.** The skeleton draws ties at Union Square/Market St Station and near San Jose Ave & Niagra Ave / Ocean Ave as well; the layout's four (22nd Street, Bayshore, the Ferry Terminal with Embarcadero BART, Great America with Lick Mill) are those the check's connection rule admits, and the rule is the only place a tie is decided.
- **Station names are the feed's in full.** The canvas's boards shorten many ("Old Ironsides", "Civic Center", "Daly City"); the drawing writes the network file's names ("Old Ironsides Station", "Civic Center BART", "Daly City BART"), as the owner's question about names leaves it.
- **No visible "Lines · size 2 of 3" chip** under the header (boards 4, 10): the size is said by the polite line ("Lines, size 2 of 3.") and shown by the zoom buttons' ends; the chip is not drawn.
- **A size step keeps the middle of the region, not of its visible part**: from 900px the region runs under the 400px pane, so a step about the middle lands about 200px right of the middle a rider sees (`stops-1440-*.png` lands in the Bay). The brief's words ("keeping the middle of the region"), not the canvas's ("the point under the pointer or the region's middle"); a gesture (WP31) keeps the point under the fingers.
- **63 static pages** in the brief: there are 62 (`/map/`, `/map/lines/`, and an Area and a Station page for each of the 30 stations). `docs/map.md` says 62.
- **The shortcut control** is 320 × 44 (four links of 78.5 each inside the kit's 3px track; 35px clear either side at 390); it was 264 × 44, three of 86. Checked at 390 by `e2e/map-shortcuts.spec.ts`.

## Done when

- [x] `pnpm build && pnpm check` green ("map assets ok: diagram layout 285 stations (12 omitted), 15 joins, 4 ties, 31 lines"); the check fails naming the id when a station is taken out or one the network file lacks is added (`packages/data/test/diagram.test.ts` does both).
- [x] Unit tests pin every run in eight directions, no shared cell, stops in order, no join without a connection (`packages/data/test/diagram.test.ts`), no two names overlapping at any size, with the one known collision above (`lines/labels.test.ts`), and with each system on alone no two lines on one segment (`lines/model.test.ts`).
- [x] Caltrain one straight stroke of 30 stops, San Francisco first; every connecting station the Bay pane's list names is a join or a tie (`lines/model.test.ts`).
- [x] Browser tests at 1440×900 and 390×844, both themes (`e2e/map-lines.spec.ts`): no tile request and no attribution line; the four shortcuts; zoom steps and the ends' reasons; BART off leaving Millbrae a Caltrain stop; a Caltrain stop's link opening its Area (without script; with script WP31 makes a press on it pick the station, and the station's card links to the Area, which the spec presses); the region scrolling by keyboard.
- [x] `pnpm qa:browser` green with `/map/lines/` in its routes, `--no-js` too. On the e2e build, after stage 5's fix, three full runs in a row (two of them with CI's `--at 2026-12-17T17:57:00-08:00`) each printed "72 runs in 17 s: all clean". Before the fix, every full run had one or two 390×844 `/map/lines/` rows with `scrollable-region-focusable` on the sheet's body (Known bugs).
- [x] `@axe-core/playwright` clean at both sizes in both themes at each of the three sizes (`e2e/map-lines.spec.ts`).
- [x] First script, gzip, before and after, for `/map/`, an Area page, a Station page and `/map/lines/`: WP30's own step in `docs/map.md` › Performance budget (`/map/` +475, `/map/palo-alto/` +427, `/map/palo-alto/platforms/` +426, `/map/lines/` 57,861 B new, without `PUBLIC_LIVE_URL`), and the run's end in `lines-run.md`.
- [ ] **Not checked here:** on the pull request's Pages preview on a phone, the diagram scrolls both ways under a finger and the page behind it doesn't. Needs a real phone and the preview.
- [x] `docs/map.md` has Lines in Pages and shortcuts and its own section; `docs/data.md` › Diagram; this handoff with the diagram at each size in both themes at 1440 and 390, every (call), and every place the tuned layout still reads badly.

## Known bugs and rough edges

- **Fixed in stage 5: the Lines sheet's body, at 390, was a scroller with nothing focusable until the island hydrated.** On `/map/lines/` the pane is the Bay's, which arrives with script (WP30's choice, for the first script). Until it does, the sheet's body holds the stand-in (`islands/BayMap.tsx` › `ModeMissing`). At peek the glance fills the sheet, so the body is its padding and the stand-in overflows it. The kit Sheet gives its body `tabindex="0"` only from an effect after hydration (`packages/ui/src/components/Sheet/Sheet.tsx`). The stand-in's one link ("listed on the Bay map") was `ct-nojs-only`, which app.css hides wherever script runs. So the page as the server rendered it was a serious axe failure (`scrollable-region-focusable`, WCAG 2.1.1) on every phone until the island hydrated, not "a few frames after hydration" as this handoff first said. `pnpm qa:browser` caught it only sometimes because its wait for islands measures each `astro-island`, which is `display: contents` and 0×0, so axe could run before hydration under load. The fix: the stand-in's link shows with script too, until the Bay's pane arrives, beside the Skeleton. `e2e/map-lines.spec.ts` › "before the island hydrates…" holds the island's entry back and runs axe's rule on the server-rendered page at 390×844 (it failed on the old build with `scrollable-region-focusable: ._body_2d8sx_63`, and passes now).
- **One name collision is known and allowed by the test** (`lines/labels.test.ts` › `KNOWN`): with BART switched off, at the whole-network size, Muni's own name for Balboa Park ("Balboa Park BART/Mezzanine Level", three lines) reaches Bayshore's name across the Caltrain line; every other side for either collides with more. The names test holds every other drawn set (the usual four, all six, each system alone, each system off) clear at every size.
- The diagram's water is a few straight-sided rings, coarser than the canvas's.

## Noticed outside scope

- The feed's names (item 8) and the twelve unlisted Muni stops (item 7) belong to the network file's owner; no issue opened by the run.
