# Handoff — `lines-owner-review` (the owner's review of the Lines run, 2026-12-15)

Written by stage 1 of the review's run, on the Lines run's branch; it goes into the same pull request ([`lines-run.md`](lines-run.md) is its draft description). The owner's seven points, built in order, each in its own commits with its tests. The pictures for each point (`docs/handoff/lines-owner-review/`) are stage 2's, not this file's. Where a point overrides the "Map: Lines" canvas (`docs/design/lines-view/`) or a brief, it says so under Deviations.

## Shipped

1. **Lines before Bay** (`e0dba1c`, `5bfae1f`): the shortcut control reads "Lines, Bay, Area, Station" (`islands/BayMap.tsx`), so Bay sits beside Area, which zooming in on it leads to. Every address is the same: `/map/` is still the Bay. `e2e/map-shortcuts.spec.ts` holds the order and walks it by keyboard; `e2e/map-lines.spec.ts` and `e2e/map-free.spec.ts` read it at 390 and 1440 and without script.
2. **A close mark, not words, lets a pick go** (`813ccca`): the picked train's card ("Stop following") and the Lines station card ("Let it go") each end in one close mark, a 44px cross in the card's top corner with no words, named for what it closes: "Stop following train 133", "Stop following this train", "Close Millbrae BART’s card" (`pane/Picked.tsx` › `CloseMark`, `lines/StationCard.tsx`; the glance's line in `pane/Glance.tsx`). Focus after it goes where the words' button sent it: the train's row, the station's row in the strip, or the strip's heading. On Lines those sit in the Line tab, so when On the map is the tab shown, letting a pick go (either close mark, or Escape) shows Line first and then moves focus (`lines/lines.tsx` › `showAndFocus`, the `ct-show` the Line panel now answers too; `b74fea9`, after the code review found focus dropping to the page). Tests: `sheets.test.ts`, `lines/pick.test.tsx`, `e2e/map-pane.spec.ts`, `e2e/map-lines-live.spec.ts` (`closeMarkShows`), `e2e/map-chrome.spec.ts`, `e2e/map-free.spec.ts`, and `e2e/map-lines-live.spec.ts` › "the pane's two tabs" › "a pick let go with On the map shown…" at 390 and 1440.
3. **Ferries stop crowding the diagram** (`1110891`; `lines/names.ts`, `labels.ts`, `chipSpots.ts`, `Diagram.tsx`, `LineStrip.tsx`, `packages/data/diagram/layout.json`):
   - At the Lines size a ferry terminal is named only where it connects (a join or a tie): San Francisco Ferry Terminal, tied to Embarcadero BART. The others are unnamed marks until Every stop. Whole network is as it was (`PlacedName.at`, drawn as `data-at`, held by the existing `[data-at]` CSS).
   - A terminal's drawn name drops its last " Ferry Terminal", " Terminal" or " Dock" by one rule (`names.ts` › `terminalNames`, `drawnName`): the endings are tried in that order, and the first whose rest is not empty and is no station's name on the diagram (of any system) is dropped; if none is, the name is kept whole. Two terminals whose rests would be the same words are both kept whole (none of the fifteen are). The full name stays the accessible name: the drawing's names are hidden from assistive technology (only Caltrain's marks are named, as links), and in the strip, where a terminal is heard, the short name is `aria-hidden` beside a `ct-sr` full name.
   - The names test now counts a tie as a stroke (`findNameStrokeCrossings`, ties' half-widths 3.5, 2.5 and 1.75 user units at the three sizes). With every system on, at each size, no name crosses a stroke, a tie or another name (the one known exception, `bayshore`/`muni:15418` at Whole network, is the test's `KNOWN` from WP30). Three layout changes made it so: Embarcadero BART's name moved from N to NW, in lines of at most 12 characters; San Francisco Ferry's name on one line (`wrap: 20`); VTA's Great America moved from (90, 116) to (83, 109), beside Old Ironsides and off ACE's crossing. `wrap` is a new optional field on a station of `layout.json` (an integer of 4 or more; `check.mjs` validates it; `docs/data.md` describes it).
   - Tests: `lines/names.test.ts` (the ferry rule, the short names, the tie crossing at Embarcadero), `lines/LineStrip.test.tsx`, `packages/data/test/diagram.test.ts`, and `e2e/map-lines.spec.ts` › "every system on (the owner's review, 2026-12-15)" (at each size in both themes, no drawn name touching a stroke or another name).
4. **The diagram can be dragged** (`a7363bc`, and `819fe24` typing its test): a mouse or pen held on the region and moved more than 5px (`DRAG_SLOP`) pans it, with `cursor: grab` and `grabbing` while it moves (`lines/gesture.ts` › `attachDrag`, in the Lines lazy part; `data-drag`, `data-dragging`). The click it ends in is swallowed for 400 ms, so a drag that starts on a train picks nothing; a shorter move is a click. Nothing is selected (`user-select: none`, `dragstart` refused, so a Caltrain stop's link is never dragged off). The region draws no scrollbars (`scrollbar-width: none`, `::-webkit-scrollbar`), is still one tab stop and scrolls with the arrow keys. A finger keeps the browser's own scrolling. Reduced motion changes nothing (a drag has no animation). A press released off the region (on the zoom buttons, past its edge) ends there: the release is heard on the window, a move with no button held ends a press whose release nothing heard, a new press replaces a stale one, and lost capture ends a drag, so a hover after it never pans and the next click is the rider's (`9d72b12`, after the code review). Tests: `lines/gesture.test.ts` › "dragging the region" (with the release off the region), `e2e/map-lines-live.spec.ts` › "dragging the diagram".
5. **No card on hover for a system** (kit `df6373a`, app `39cae1c`): the kit SystemCard opens only when its head is pressed (a click, Enter, Space or a tap). The hover peek, `onHead`, and the `peek` and `pinned` states are gone; the state is `rest` or `open`, and `useSystemCards` has no timer and no listener. A pointer resting on a head only takes the hover colour (`hover: hover` devices). The hint under "Rail and ferries" first read "open one for its key" (point 5's commit) and, once the key left the cards, "open one for its lines" (point 6). Kit: `SystemCard.tsx`, `useSystemCards.ts`, `SystemCard.module.css`, `README.md`, `preview.html`, `packages/ui/test/systemcard.test.tsx`, `docs/kit.md`. App: `pane/OnTheMap.tsx`. Tests: `e2e/map-pane.spec.ts` › "at 1440 / at 390, a pointer resting on each head opens nothing and moves nothing; a press opens one".
6. **One key for every system, outside the cards** (kit `5b44588` and `697105c`, app `efcf019`):
   - Kit: SystemCard has no `legend` (and no `SystemLegend` type). An opened card holds only its `chips`, in the element its head controls (hidden and empty at rest). Without chips the head is words, not a button, with no chevron and no `data-state` (Caltrain, with one line; a system missing from the week's data). Both heads carry `data-head`.
   - App (`pane/OnTheMap.tsx` › `SystemKey`, `pane/systemKeys.tsx`, which now holds the `SystemLegend` type, `pane/OnTheMap.module.css` › `.key`): one card, "Key", in On the map under the cards, their status line and "Show the usual systems", above Roads. It is one group a screen reader hears named "Key" (`role="group"`, labelled by its `h4`). It holds the marks of the systems switched on, grouped by system in the cards' order, each under its name (`h5`): Caltrain's services, the train marks ("Boats" for ferries), "No live data right now" where that holds, the stop marks and where the system meets Caltrain, a solo system's "Each in its own colour now", and how often it is asked. With every system off it says "No system is on the map, so there are no marks to explain. Switch one on above to see its key here." Without script it lists the usual four systems' marks, with their lines (there are no chips), each ending "Live positions need script.". The stations list now says "What each station mark means is in the Key, under On the map."
   - Tests: `packages/ui/test/systemcard.test.tsx`; `baymap/sheets.test.ts` › "the Key follows the switches…", "no card holds a key…", and the no-script cases; `e2e/map-pane.spec.ts` › "the Key under the cards follows the switches, in the cards' order; no card holds a key"; `e2e/map-free.spec.ts` (without script, and BART alone); `docs/map.md` › Systems › The Key.
7. **Two tabs in the Lines pane, under the picked card** (`f408897`; `lines/lines.tsx` › `Tabs`, `bay.tsx` › `linesPane("strip", onTheMap)`, `lines/lines.module.css`, `islands/BayMap.tsx` › `toSystems`):
   - The kit's SegmentedControl in its tabs mode, a tablist named "Lines panel": "Line" (the line chooser and the strip, with the train key under it) and "On the map" (the system cards with switches and chips, the Key, Roads). Arrow keys, Home and End move between them; one tab stop. Each tab controls a `role="tabpanel"` named for it; the other is `hidden`, so the keyboard reaches nothing in it, and both stay drawn (a card opened under On the map is still open on return).
   - "Line" is shown first, and again when a line is chosen on the diagram (a stroke, a line's name or its end chip), by a strip's or a station card's line chip, or when a train is picked (from the diagram, the strip or `?train=`). The choice is the view's shared state (`Shared.tab`), never stored, and leaving Lines puts it back on Line, so the next visit opens there, by a shortcut as by a reload.
   - The phone's sheet holds the same tabs. Its Systems button sends `ct-show` from On the map's heading, so the panel shows at once and focus can move to the heading. Letting a pick go sends it from the Line row focus goes back to (point 2).
   - The panels are `display: flow-root`, so the strip replacing its skeleton never moves the panel (`e2e/map-modes.spec.ts` › no layout shift at hydration caught it).
   - The Bay and Area panes are unchanged except for points 5 and 6.
   - Tests: `lines/pick.test.tsx` › "the pane's tabs"; `e2e/map-lines-live.spec.ts` › "the pane's two tabs" (at 390 and 1440 in both themes with axe on each tab; the keyboard reaching every control in the shown panel and none in the hidden one; a train picked from the diagram showing its row under Line; a line chosen on the diagram showing Line; not kept past a reload or a visit to Bay; focus after a pick let go with On the map shown; the phone's Systems button); the switches' tests on Lines open the On the map tab first (`e2e/map-lines.spec.ts`, `e2e/map-lines-live.spec.ts`).

**Docs:** `docs/map.md` (the shortcuts, Systems › The Key, each system's card, Lines › the pane's two tabs, Scrolling, Names, Tests), `docs/kit.md` (SystemCard, MarkKey), `docs/data.md` (`wrap`), `docs/handoff/lines-diagram.md`, `line-switches.md`, `lines-live.md` and `lines-run.md`.

## The ferry terminals' names, before and after

The 15 terminals on the diagram, as the network file names them and as the diagram now draws them. The full name is still what a screen reader hears.

| The network file's name | Drawn |
| --- | --- |
| Alameda Bohol Circle Immigrant Park Dock | Alameda Bohol Circle Immigrant Park |
| Alameda Seaplane Lagoon Ferry Terminal | Alameda Seaplane Lagoon |
| Angel Island-No Service to Tiburon | Angel Island-No Service to Tiburon (unchanged) |
| Harbor Bay Ferry Terminal | Harbor Bay |
| Larkspur | Larkspur (unchanged) |
| Main Street Alameda Ferry Terminal | Main Street Alameda |
| Mare Island Ferry Terminal | Mare Island |
| Oakland Ferry Terminal | Oakland |
| Oakland Jack London Square Water Shuttle Dock | Oakland Jack London Square Water Shuttle |
| Richmond Ferry Terminal | Richmond |
| San Francisco Ferry Terminal | San Francisco Ferry (Caltrain's "San Francisco" is taken) |
| Sausalito | Sausalito (unchanged) |
| South San Francisco Ferry Terminal | South San Francisco Ferry (Caltrain's "South San Francisco" is taken) |
| Tiburon-No Service to Angel Island | Tiburon-No Service to Angel Island (unchanged) |
| Vallejo Ferry Terminal | Vallejo |

At the Lines size only "San Francisco Ferry" is drawn; the other fourteen are drawn at Whole network and Every stop.

## Deviations from the spec

Each overrides the canvas or a brief because an owner's point says so, unless marked as a reading of the point.

- **Point 1, the shortcut order.** WP30's brief and the canvas: "Bay, Lines, Area, Station". Built: "Lines, Bay, Area, Station".
- **Point 2, the close mark.** Board 2 draws "Let it go" in words, and the picked card (boards 53 to 58 and the Bay pane's) "Stop following". Built: one named cross in the card's top corner.
- **Point 3, the ferry names.** WP30 kept station names "the feed's in full", and the canvas's boards shorten them by hand. Built: only the terminals are shortened, by one rule. The rule's check that what is left must not be any station's name on the diagram is stricter than "unique among terminals" (a reading: "San Francisco" would read as Caltrain's). At the Lines size, terminals are unnamed unless they connect. Embarcadero BART's name side (N to NW), its wrap, San Francisco Ferry's wrap and Great America's place in `layout.json` moved to keep names off ties.
- **Point 4, the scrollbars.** WP30's region showed the platform's scrollbars. Built: none drawn; it still scrolls. The drag is mouse and pen only, and a finger keeps native scrolling (a reading: a touch drag already scrolls).
- **Point 5, the peek.** Boards 33 and 51 draw a key peeking on hover, and WP23 built it. Built: nothing opens on hover. Board 51's parity step (`e2e/map-parity.spec.ts`, run with `PARITY=1`) now expects the pointed-at card at rest.
- **Point 6, the keys.** Boards 33, 51, 62, 66, 67 and 76 draw each system's key inside its card, and WP32's brief has the chips "whenever the card is open" beside the key. Built: one Key under the cards; an opened card holds only its chips; Caltrain's card has no disclosure. Board 51's parity step opens BART's card, since Caltrain's no longer opens.
- **Point 7, the tabs.** Board 26 (and WP31's brief) puts On the map above the strip in one list. Built: two tabs under the pick's card.
- **Readings of the points, for the owner:**
  - The tabs are ordered Line then On the map, as well as Line shown first.
  - A station picked doesn't change the tab: its card is above the tabs, and its line chips show Line. Only a train's pick counts as "a pick that belongs to a line".
  - Letting a pick go with On the map shown shows Line, so focus can go where it went before (its row); the other way, keeping On the map and focusing its tab, would lose the rider's place in the strip.
  - The freshness key ("Train key, every system") stays under Caltrain trains now and under the strip, apart from the Key.
  - Without script the Key lists the usual four systems, not all six, as "every usual system" says.
  - The panels are named by `aria-label` ("Line", "On the map"), because the kit's SegmentedControl gives its tabs no ids to point `aria-labelledby` at. No kit change was needed for the tabs.

## Done when

- **Point 1:** [x] the control reads "Lines, Bay, Area, Station" at 390 and 1440 and without script (`e2e/map-shortcuts.spec.ts`, `map-lines.spec.ts`, `map-free.spec.ts`).
- **Point 2:** [x] each card lets its pick go by one close mark named for it, with no words, in both themes (`closeMarkShows` in `e2e/map-lines-live.spec.ts`; `e2e/map-pane.spec.ts`). [x] Escape still lets a pick go, the polite line is unchanged, and focus goes where it went before, with either tab shown (`e2e/map-lines-live.spec.ts`, at 390 and 1440).
- **Point 3:**
  - [x] At the Lines size only the connecting terminal (San Francisco Ferry Terminal) is named; Whole network as before (`names.test.ts`).
  - [x] One tested rule shortens the names; the full name is the accessible name in the diagram and the strip (`names.test.ts`, `LineStrip.test.tsx`).
  - [x] The 15 names before and after are above.
  - [x] With all six systems on, at each size in both themes, no name touches a stroke or another name (`e2e/map-lines.spec.ts` › "every system on"; `names.test.ts` now counts ties).
  - The two tight stacks at Whole network (below) don't touch, and are for the owner's eye.
- **Point 4:**
  - [x] A browser test drags and the scroll follows; a click on a train picks; the keyboard scrolls; no scrollbar at 1440 (`e2e/map-lines-live.spec.ts` › "dragging the diagram").
  - [ ] **Not checked here:** with a real mouse and a real pen. Touch is unchanged by design.
- **Point 5:**
  - [x] Resting a pointer shows nothing new at 1440 and at 390 (`e2e/map-pane.spec.ts`).
  - [x] Pressing opens; the kit's tests and the map's browser tests say so.
  - [ ] **Not checked here:** on a real phone.
- **Point 6:**
  - [x] No card holds a legend, the Key follows the switches in a browser test, and it is one group named "Key" in the accessibility tree (Playwright's `getByRole("group", { name: "Key" })`).
  - [x] `docs/map.md` › Systems says where the key is.
  - [ ] **Not checked here:** with a screen reader running.
- **Point 7:**
  - [x] Tabs at 390 and 1440 in both themes.
  - [x] The keyboard reaches every control in the shown panel and none in the hidden one.
  - [x] A train picked from the diagram shows its row in "Line".
  - [x] axe (WCAG 2.2 A/AA) is clean with each tab.
  - [ ] **Not checked here:** the phone's sheet on a real phone.
- **All:** this stage's checks are in [`lines-run.md`](lines-run.md) › How it was verified, quoted. [ ] **Not checked here:** the pull request's Pages preview; the owner's look at each point (stage 2's pictures).

## Known bugs and rough edges

- **Whole network, two tight stacks** (pre-existing; Whole network is kept as it was): "San Francisco Ferry" and "Embarcadero / BART" stack about 3.5 px apart with different right edges, and "Oakland Jack London Square Water Shuttle" and "Alameda Bohol Circle Immigrant Park" stack tightly. Neither touches (the names test holds it). For the owner to judge in stage 2's pictures.
- **Before the line switches' chunk comes** (just after hydration), no system card has a disclosure: the chips decide it, and they load with the chunk. The heads become buttons, with their chevrons, when it lands. The chevron's column is kept empty until then (`697105c`), so the words wrap the same and nothing moves.
- **On Lines the Bay pane's title still reads "Trains on the Bay now"**, as WP31 left it.

## Noticed outside scope

- None new. The Area pane's "Show the usual systems" and chips still don't know about lines (`line-switches.md`); no issue opened, as the run opens none.
