# WP26 Map: a system's trains and stations by line, in its card

> **Withdrawn, 2026-12-13.** The owner replaced this design before a thread started it: a system's trains and stations no longer go inside its card. They are the Lines view's strip ([WP31](wp31-lines-live.md), #269), which closes #236, and the line chips become switches ([WP32](wp32-line-switches.md), #270). What is kept from here: the Chip, `lineLabel`, a train's row and a stop's other-line chips (board 90). The notes are [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../superpowers/specs/2026-12-13-map-lines-view-notes.md). Don't build from this brief. As built in WP31: a train's row and a stop's other-line chips are the strip's (`apps/web/src/baymap/lines/LineStrip.tsx`, its rows in `lines/strip.ts`; `docs/map.md` › Lines), in the Lines view's pane rather than inside a system's card.

Labels: `map`, `screen`, `a11y`, `live`. Branch: `thread/system-lists` from `main`. Agent: any. Issue: #236.

You are one thread giving every other system's trains a way in without a pointer. Today only Caltrain's trains are buttons in the page; BART's, VTA's, Muni's, the ferries' and regional rail's are dots a pointer can pick and nothing can focus. With one system on that isn't Caltrain, its card in the pane gains its lists: a row of line chips, and under the chosen line its trains and its stations. Read `CLAUDE.md` (Component rules, Motion, Data honesty), `docs/map.md` (Systems, Picking a train, The sheet), `docs/handoff/muni-refine.md` and `docs/handoff/map-pane.md`, and the design: [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](../superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md) › note 1. The owner answered the issue's four questions there; lines marked (call) are built as written and named in your handoff.

**The design is drawn:** `docs/design/map-pane/`, boards 87 to 90 (a system's card with its lists in both themes, every state; `source/SystemLists.dc.html` has the markup and the words) and the spec on board 97. Build to them, and list every difference in the handoff. Where a board and the notes disagree, the board wins. Board 89 (Caltrain's card holding its own lists) is not in this package.

**Depends on:** WP29 (the kit's Chip) and WP27 (#247, the phone's sheet) merged. #237 (the cards, the modes, `otherTrainParts`) and #244 (the stations list, the page network's stop lists) are in. **Runs beside WP25 (#232)**, which makes a station's button pick the station: the seam between you is `SystemStations`'s `onStop` prop. You change where the list is drawn and what a stop's other lines are; WP25 changes what `onStop` does. Whoever merges second rebases. WP27 (#247, the phone's sheet) touches `islands/BayMap.tsx` too; rebase on `main` before the PR.

## What to build

1. **Line chips**: the kit's Chip (built by WP29, #241's package; boards 83, 85 and 86), one per line of the system in the key's order, `aria-pressed` on the chosen one. The dot is the line's own colour, or its system's token where the agency publishes none. A system with one line shows no chips. No kit change is expected here; if the Chip needs one, it goes in its own commit with its README and `preview.html`.
2. **What a chip says**, one tested function (`apps/web/src/baymap/lineLabel.ts`), as the owner ruled on 2026-12-08: the line's name as riders say it, never a made-up code. A colour word with a trailing "Line" dropped (Blue, Green, Orange); Muni's letter; ACE by its own initials and Capitol Corridor whole; a ferry route's name less a trailing "- San Francisco Ferry" or "Ferry" ("Oakland Alameda Water Shuttle" as "Water Shuttle"). The chip's accessible name is the line's full name ("Green line"). A test runs it over every system in the committed `packages/data/generated/network.json` and fails if two lines of one system share a label.
3. **Where the lists live.** With exactly one system on that isn't Caltrain (`solo(systems)`), that system's card in "On the map" is shown open and holds, under its key: the line chips, then the chosen line's heading ("Green line · 9 trains"), its trains, its stations. The stations section #244 put above Caltrain's stations (`bay.tsx`, `pane/SystemStations.tsx`) moves into the card and its `<details>` per line go: one line shows at a time. The key's own "Lines" list is the chips while they show; don't list the lines twice. The first line in the key's order is chosen at first, or the picked train's line when a train of this system is picked. The choice isn't stored.
4. **A line's trains** (`pane/SystemTrains.tsx`, new), from the network view's vehicles for that line:
   - grouped by destination ("To Daly City"), a group for trains with no destination last, each group in the order the line runs (`alongM`, with `reverse`);
   - each row a real button with `aria-pressed` and `data-train-row`, as Caltrain's rows have: the kind's icon (`KIND_ICON`), where the train is, and how its place is known with the kit TrainMark for that state. Every word from `words.ts` › `otherTrainParts`; a part the view doesn't give is left out;
   - choosing a row picks the train exactly as a tap on its dot does (`?train=<system>:<id>`, the badge, the card at the top of the pane, the one polite line); choosing the picked row lets it go; "Stop following" returns focus to its row;
   - a row is said in full to a screen reader: "Green line to Daly City, between Union City and South Hayward, estimated from BART's stop times";
   - until the network stream answers, a two-row Skeleton; answered with none on this line, "No trains on this line right now"; a silent system, the card's own "No live data right now" and no list.
5. **A line's stations**, #244's list for the chosen line, with one change: where a stop is on other lines of the system, those lines are their chips after its name (in place of "Also K, L, M and N"), and each is a button named "Show this stop on the Green line" that chooses that line, scrolls its list to the same stop and moves focus to that stop's button. The systems to change to stay as words.
6. **Nothing new on the map.** Another system's train stays a dot; no chip.
7. **Script.** The lists and the chips' use load with the map's lazy chunk, not `/map/`'s first script (it has about 3 KB of room; #242). `e2e/map-modes.spec.ts` reads the built graph: add the new files to the side it pins.

## Rules that hold

- Real buttons, one pick at a time, nothing focusable that isn't visible.
- The lists are in the page's order after the map, inside the card.
- "Estimated" is said wherever a place is estimated. No count, time or place is invented: a line with no vehicles in the view has no rows.
- Caltrain is unchanged: its trains list and its stations stay where they are, whatever is switched on.
- Motion: choosing a line swaps the group at once (a Roll on the chip's colour only); nothing slides. Reduced motion: the same.

## You own

- `packages/ui/src/components/SystemCard/**` for the slot under its key, with README, `preview.html` and tests in `packages/ui/test/`
- `apps/web/src/baymap/lineLabel.ts` (new), `pane/SystemTrains.tsx` (new), `pane/SystemStations.tsx`, `pane/OnTheMap.tsx`, `pane/pane.module.css`, `pane/OnTheMap.module.css`, `bay.tsx`, `cardWords.ts`, a few lines of `words.ts` and `islands/BayMap.tsx` (focus after "Stop following"), and their tests
- `apps/web/e2e/map-system-lists.spec.ts` (new), and the cases in `e2e/map-stops.spec.ts` and `e2e/map-modes.spec.ts` that the move changes
- `docs/map.md`, `docs/kit.md`, `docs/handoff/system-lists.md`

## Milestones (one commit each, one PR at the end)

1. The system card's slot for its lists (the kit's SystemCard, in its own commit with README, preview and tests).
2. `lineLabel` and its test over the network file.
3. The stations list inside the card, one line at a time, its other-line chips switching the group.
4. The trains list: rows, words, the pick, focus.
5. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green, `pnpm ds:build` green; `/map/`'s first script no larger than `main`'s by more than 300 B, and the PR gives the figure before and after.
- [ ] Unit tests pin: every system's labels are unique; a row's words for an estimated, a reported and a timetable place, and with the destination or a stop missing; the groups' order; a line with no trains; the chosen line following a picked train.
- [ ] Browser tests at 1440×900 and 390×844, on the e2e build's fixture network: with only BART on, its card is open with a chip for each of its lines; choosing Green shows Green's trains and stations and no other line's; a train's row picks it (the badge on the map, the card at the top, `aria-pressed`) and a second press lets it go; a stop's Yellow chip switches to Yellow with that stop in view and focused; with BART and Caltrain both on there are no chips and no BART list, and Caltrain's list is as on `main`; with only Caltrain on, nothing changes from `main`.
- [ ] With the keyboard alone: from the Systems switches to a BART train picked and back, every step visible; a screen reader hears a row in full and a pick once.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with each system on alone; a pressed chip is turned over (ink ground, surface words), so no word sits on a line's colour.
- [ ] Checked on the PR's Pages preview with a phone: Muni alone, the N's trains, one picked.
- [ ] `docs/map.md` no longer says other systems' trains are pointer-only or that the stations list is a section of its own; `docs/handoff/system-lists.md` from the template, with screenshots of each system alone in both themes at both sizes and every (call) it built.

PR titled "map: a system's trains and stations by line, in its card", closing #236. Don't republish the Design System.
