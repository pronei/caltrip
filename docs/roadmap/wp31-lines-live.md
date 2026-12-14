# WP31 Map: Lines, live: trains on the lines, a pick from the picture, one line stop by stop

Labels: `map`, `screen`, `live`, `a11y`. Branch: `thread/lines-live` from `main`. Agent: any; it needs a real phone at the end. Issues: #269, #236.

You are one thread making the Lines view (WP30, #268) the place a rider sees every system's trains and picks any of them. Today only Caltrain's trains can be reached without a pointer; BART's, VTA's, Muni's, the ferries' and regional rail's are dots (#236). Here every train sits on its line between the two stops it is between, a train or a station is picked from the diagram, and the pane holds one line at a time as a strip of real buttons, which is the keyboard's and the screen reader's way to all of it. Read `CLAUDE.md` (Component rules, Motion, Data honesty), `docs/map.md` (Every system's trains, Caltrain's trains, Picking a train, A train's card, The sheet, and WP30's section on Lines), `docs/handoff/lines-diagram.md`, and the design: [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../superpowers/specs/2026-12-13-map-lines-view-notes.md), sections 5 and 6. Lines marked (call) there are built as written and named in your handoff.

**The design is drawn**: the canvas "Map: Lines", exported 2026-12-13 into [`docs/design/lines-view/`](../design/lines-view/README.md). Yours are board 26 (the strip: four lines and every state), boards 1 and 3 (the strip and the Lines pane, interactive: read `source/Strip.dc.html` and `source/LinesPane.dc.html` for the states a picture doesn't show), board 2 (a picked station's card), boards 4 to 7 and 15 to 20 (a train and a station picked, at 1440 and 390, in both themes), boards 23 and 24 › Trains and › A picked station, and focus, and board 29 (the spec: measurements, motion, keyboard order, what a screen reader hears). Build to them and say every difference in the handoff. Boards 30 to 38 are the Map pane canvas's parts, unchanged; its board 90 (`docs/design/map-pane/source/SystemLists.dc.html`) is where the strip's rows came from, and boards 87 to 89 (lists inside a system's card) are not built: WP26 is withdrawn.

**Where the canvas and the text below differ, the canvas wins.** It changed these (board 29):

- **Another system's train is a dot in its line's own colour**, not its system's, in TrainMark's four states. The kit's TrainMark gains a `color` prop for it: a kit change in its own commit, with its README, `preview.html` and tests.
- **At Whole network a train is a 7 px dot** in its line's colour (Caltrain's in Signal red), with no chip and no number, picked through a 44px target. Numbers come at Lines, where a Caltrain train is the kit's TrainChip (`sm`) on the side the names are not, with an arrow for its way. A picked train is the 28 px Badge with the Signal pulse.
- **The strip is a new list**, not the kit's LineStrip turned upright: an `<ol>` of the line's stops in order, each train a button between the two stops it is between. Its rows are a stop, a train and a fold: a run of three or more quiet street stops (Muni's, VTA's) folds into one row that says how many and from where to where, opens as a plain disclosure, and never folds while a train is in it. Caltrain's quieter stops are set smaller and never folded. Its states are board 26's: loading (the kit's Skeleton), no trains, no live data ("No live data from BART right now, so no trains are placed. Its stops are below."), a train's row picked, a stop's row picked, focus.
- **The chooser** lists every line, grouped by system; a system that is switched off keeps its group, disabled, and the group says so.
- **A picked station** opens the card of board 2 in the pane: its name and system, its lines as chips, "change for" in words, and its two links. It is the station block of item 2 below, drawn.
- **Motion and words** are board 29's tables: a pick, choosing a line, a train corrected; what the region, a row, a pick, a size change and a chip say.

The canvas lists StopStrip under "New for the kit"; (call) it is built here, in `apps/web/src/baymap/lines/`, with the diagram.

**Depends on:** WP30 (the diagram), WP29 (the kit's Chip) and WP27 (#247, the phone's sheet) merged. **Runs beside** WP32 (#270, switching single lines) and WP25 (#232, a card for any station). With WP32 you meet at which lines are drawn: read its state where it has merged, and draw every line of a system that is on where it hasn't. With WP25 you meet at the station's pick (below). Whoever merges second rebases.

## What to build

1. **Trains on the lines.** From the live `network` view the page already reads (`useLive<NetworkView>("network")`), for every line that is drawn:
   - a train's place is between its previous and next stop, as far along as `baymap/moving.ts` › `alongAt` puts it between their two `alongM`, on the diagram's run between those two stops; one standing at a stop sits on it; one with no previous stop sits at its next. A test pins the place for each case and for a line drawn in both directions.
   - **What a mark says** is what it says on the map: Caltrain's is the kit TrainChip with its number; another system's a dot in its line's colour in the four states of the kit TrainMark (reported, ageing, estimated, from the timetable). No tail and no ring on the diagram.
   - Between reports a mark moves along its run as it does on the map, and a new report corrects it with the Glide of at most 600 ms; under reduced motion it holds its place until the next report. Figures never fade.
   - At the whole network size a train is a 7 px dot in its line's colour (Caltrain's in Signal red), on its trunk where there is one.
   - Until the stream answers, no trains and no word that there are none (`lib/heard.ts`); a system with no live data keeps its lines and says so where its card does. The timetable's Caltrain trains are drawn as on the map when there is no live service.
   - The marks are a pointer's: 44px targets inside an `aria-hidden` layer, `tabindex="-1"`, as the map's are.
2. **Picking from the picture.** One pick at a time, in the address, never stored.
   - **A train:** a tap or click on its mark picks it exactly as its dot on the map does (`?train=<id>`, the picked card at the top of the pane, the one polite line); its mark becomes its badge (`baymap/Badge.tsx`); a second tap lets it go. The hover card for any train (WP24) isn't shown on this view (call): the picked card in the pane carries what it says, how the train has run lately included.
   - **A station:** a tap on its mark picks it (`?stop=<system>:<id>`, WP25's grammar; picking a train clears it and the other way round). The mark is turned over (ink ground) and its name shows at every size. If WP25 has merged, its card is what opens, in the pane from 900px and in the sheet under it (call: on this view the card is never beside the mark). If it hasn't, a station block heads the pane: the name, its system, the lines that stop there as Chips, the systems to change to in words (`labels.ts` › `changeFor`), and for a Caltrain station the links to its Area and its platforms. No departure time is shown that WP25's view doesn't give.
   - **A line:** a tap on a stroke or on a line's name chooses that line in the strip.
   - Escape, the card's close button, or a tap on the empty diagram lets a pick go.
3. **The strip** (`apps/web/src/baymap/lines/Strip.tsx`, new): in the Lines view the pane holds, under the picked card and On the map, one line stop by stop, in place of "Caltrain trains now" and the stations list. The Bay and Area panes are unchanged.
   - **Which line:** a real `<select>` with a visible label, "Line", its options every line, grouped by system (`<optgroup>`), each by its full name ("BART Green line"); a system that is switched off keeps its group, disabled and labelled so. Caltrain at first, or the line of what is picked; the choice isn't stored.
   - **The heading:** "Green line · 10 trains", the count from the view, and no count until the stream has answered.
   - **The stops** in the line's order down a stroke of its colour, each with the kit ConnectionMark as the stations list has it. A Caltrain stop is the link to its Area it is today, with its Express badge and its note. Another system's stop is a button (`aria-pressed`) that picks the station. Where a stop is on other lines of its system, those lines are Chips after its name, labelled by one tested function (`baymap/lineLabel.ts`: the line's name as riders say it, the owner's ruling of 2026-12-08, as WP26's brief worded it, unique within a system over the committed network file); each is named "Show this stop on the Green line", chooses that line, and puts the same stop in view and in focus. The systems to change to stay as words.
   - **The trains** sit between the two stops they are between, or on the stop they stand at, each a real button with `aria-pressed` and `data-train-row`. Caltrain's rows are `pane/TrainsNow.tsx`'s, each saying its direction. Another system's row is the kind's icon (`pane/Picked.tsx` › `KindTile`), where it is going, where it is and how that is known with the TrainMark for that state, every word from `words.ts` › `otherTrainParts`; a part the view doesn't give is left out. A row is said in full to a screen reader: "Green line to Daly City, between Union City and South Hayward, estimated from BART's stop times". Choosing a row picks the train; choosing the picked row lets it go; "Stop following" returns focus to its row.
   - **Focus and the picture agree:** focus on a row rings its mark on the diagram and scrolls it into view if it is outside; a pick made on the diagram scrolls its row into view without moving focus.
   - A line with no trains in the view says "No trains on this line right now", once the stream has answered. Nothing is invented.
   - The strip's code is in the Lines mode's lazy part, not in any page's first script.
4. **Size by gesture.** A pinch on the diagram, or ctrl and the wheel, steps the three sizes and keeps the point under the fingers or the pointer where it was. `touch-action: pan-x pan-y` on the region, so a pinch doesn't zoom the page. The buttons from WP30 stay, so nothing depends on the gesture (WCAG 2.5.7).
5. **Where it opens.** With a pick in the address, at the lines size with the pick in the visible part of the region; otherwise at San Francisco (call). From 900px the pane's width is outside the visible part; on a phone the sheet's peek is.
6. **The phone.** The sheet's two lines at peek are the Bay's glance as it is with nothing picked, and the pick's with one. Choosing a line on the diagram raises the sheet from peek to half at the strip; a train picked on the diagram at peek raises it to half at its card, as on the map. WP27's drag, step and tap-to-lower hold here unchanged.
7. **The words that point here.** The diagram's region is named "Diagram of Bay Area rail lines and ferries. It scrolls. Every train and station is also in the list after it, one line at a time." The Bay map's canvas keeps its sentence, and it is now true: its list is Caltrain's, and the link WP30 added says where every other line's is.

## Rules that hold

- Real buttons and links; one pick at a time; nothing focusable that isn't visible.
- "Estimated" is said wherever a place is estimated. No count, time or place is invented: a line with no vehicles in the view has no rows.
- The strip is in the page's order after the diagram.
- Motion: choosing a line swaps the strip at once (a Roll on the chip's colour only); a mark's correction is a Glide; the badge's Signal pulse is the only loop. Every one has its reduced-motion twin.
- `/map/lines/` stays under 70 KB of first script; no other map page grows by more than 300 B.

## You own

- `apps/web/src/baymap/lines/**` (the trains, the picks, `Strip.tsx`), `baymap/lineLabel.ts` (new), a few lines of `words.ts`, `selection.ts`, `history.ts` and `islands/BayMap.tsx` (the pick's address, focus after "Stop following", the sheet's glance), and their tests
- `apps/web/e2e/map-lines-live.spec.ts` (new), and the cases in `e2e/map-lines.spec.ts` and `e2e/map-modes.spec.ts` this changes
- `docs/map.md`, `docs/handoff/lines-live.md`; `docs/roadmap/wp26-system-lists.md` only to keep its withdrawn note true

## Milestones (one commit each, one PR at the end)

1. Trains on the lines, with the place's tests.
2. The pick: a train, a station, a line, with the address and the station block or WP25's card.
3. `lineLabel` and its test over the network file; the strip's stops, with other-line chips switching the line.
4. The strip's trains: rows, words, the pick, focus and the picture agreeing.
5. Size by gesture, where it opens, the phone's sheet.
6. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green; first script, gzip, before and after for `/map/lines/` and `/map/`, in the PR.
- [ ] Unit tests pin: a train's place between two stops, standing, with no previous stop, and running against the line's order; every system's line labels unique; a row's words for an estimated, a reported and a timetable place, and with the destination or a stop missing; a line with no trains; the chosen line following a pick.
- [ ] Browser tests at 1440×900 and 390×844, on the e2e build's fixture network: a BART train's mark is on its line between the two stops its row names; a tap picks it (the badge, the card, `aria-pressed` on its row, `?train=`) and a second lets it go; choosing BART Green in the select shows Green's stops and trains and no other line's; a stop's Yellow chip switches to Yellow with that stop in view and focused; a station's mark picks it and `?stop=` is in the address, and picking a train clears it; a pinch steps the size and the page doesn't zoom; a page opened with `?train=` shows that train in the visible part.
- [ ] With the keyboard alone: from the select to a BART train picked and back, every step visible, the mark ringed on the diagram; a screen reader hears a row in full and a pick once.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes, with a train picked and with a station picked.
- [ ] Checked on the PR's Pages preview with a phone: Muni's N chosen, one of its trains picked from the strip and one from the diagram; say which phone and browser.
- [ ] `docs/map.md` no longer says other systems' trains are pointer-only; `docs/handoff/lines-live.md` from the template, with a picked train and a picked station in both themes at both sizes, every (call) it built and every difference from board 90.

PR titled "map: Lines, live, with every train a button", closing #269 and #236. Don't republish the Design System.
