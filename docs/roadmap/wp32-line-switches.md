# WP32 Map: a switch for every line, in step with its system's

Labels: `map`, `screen`, `a11y`. Branch: `thread/line-switches` from `main`. Agent: any. Issue: #270.

You are one thread letting a rider switch single lines on and off. Today there is one switch for each system; BART is all six of its lines or none. Each system's card gains its lines as chips, grouped under that system, and a line switched off is gone from both pictures, the geographic map and the Lines view, with its trains. The owner's rule is that the two kinds of switch never disagree. And On the map moves to the top of the pane, where the owner asked for it first. Read `CLAUDE.md` (Component rules, Motion), `docs/map.md` (Systems, Every system's trains, The sheet), `docs/kit.md` › SystemCard and › Chip, and the design: [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../superpowers/specs/2026-12-13-map-lines-view-notes.md), sections 1 and 7. Lines marked (call) there are built as written and named in your handoff.

**The design is drawn**: the canvas "Map: Lines", exported 2026-12-13 into [`docs/design/lines-view/`](../design/lines-view/README.md). Yours are boards 27 and 28 (a system's card with its line chips in four states, the ferries' twelve, and the Bay pane's new order, in both themes), boards 36 and 32 (the Chip and the SystemCard as the Map pane canvas has them) and board 29 (the spec). Build to them and say every difference in the handoff. The lists of the Map pane canvas's board 87 are not built.

**Where the canvas and the text below differ, the canvas wins.** It changed these:

- **A pressed chip is not turned over.** It has an ink border, its dot filled with the line's colour, and a check; an unpressed one has a dashed border and a hollow dot. The shape says it, not the colour.
- **A chip is named** "BART Green line, shown" or "BART Green line, hidden", with `aria-pressed`.
- **The card's note always counts lines**: "6 lines · 38 trains · estimated from BART's stop times" with all of them on, "3 of 6 lines · 31 trains · …" with some off, "Off · 6 lines" when the system is off; the ferries' says routes and boats.
- **The ferries' twelve** wrap to as many rows as they need, 36 px tall and 8 px apart so each target is 44px, their names shortened by one rule (no "Ferry", no pair of terminals).
- **The Bay pane's order** is the picked card, On the map, "Caltrain trains now" with the link to Lines under it, the stations.
- **On the diagram** a line switched off Departs (220 ms) and its bundle closes up with Carry (320 ms); under reduced motion it is gone at once (board 29, Motion). On the geographic map it is drawn at once, as below.

**Depends on:** WP29 (the kit's Chip, and its work on SystemCard) merged. **Runs beside** WP30 (#268) and WP31 (#269), the Lines view. You own the state and the geographic map's side of it; the Lines view reads the state. If WP30 has merged, make its drawing follow the state in this PR; if it hasn't, WP30 or WP31 does when it rebases, and you say so on its issue. WP27 (#247) touches `islands/BayMap.tsx` too.

## What to build

1. **The state** (`apps/web/src/baymap/systems.ts`, beside the systems'): which lines are switched off, by the network file's line id, kept on the device (`localStorage`, `caltrip.mapLines`), never in the address. A line the data gains later starts on; an id the data no longer has is dropped; blocked, full or odd storage gives every line on and the switches still work for the visit, as the systems' do.
2. **The two switches agree**, in one tested function that every change goes through:
   - a system's switch turns every line of it on, or the system off;
   - a system's last line switched off switches the system off;
   - a line switched on while its system is off switches the system on, with that line alone;
   - "Show the usual systems" puts the usual four on with every line (`systems.ts` › `isUsual` is true only then).
   A system is never on with no line drawn. The phone's Systems button counts systems, as now (`systemsLabel`).
3. **The chips**, in each system's card under On the map (`pane/OnTheMap.tsx`, `pane/systemKeys.tsx`, the kit SystemCard): for a system with more than one line, its lines as kit Chips, pressed when drawn, in the key's order (`network.ts` › `byKeyName`), in place of the key's own "Lines" list, which named the same lines. They show whenever the card is open, whatever else is switched on.
   - The dot is the line's own colour, or its system's token where the agency publishes none. A pressed chip has an ink border, a filled dot and a check; an unpressed one a dashed border and a hollow dot (board 27); no word sits on a line's colour.
   - The label is the line's name as riders say it, from `baymap/lineLabel.ts` (WP31 adds it; if it isn't on `main`, add it here as WP31's brief words it and say so on its issue). Its accessible name is the line's full name with its system and whether it is drawn ("BART Green line, shown"); `aria-pressed` says it too.
   - A system that is off shows its chips unpressed, and pressing one is the third rule above.
   - The ferries' twelve wrap. Caltrain, with one line, has none.
   - **Without script** the chips aren't there, and each system's key lists its lines in plain markup, as it does now.
   - If the kit's SystemCard needs a place for them that it lacks, that is a kit change in its own commit, with its README, `preview.html` and tests.
4. **The card says it.** With some of a system's lines off, its note leads with how many are drawn, "3 of 6 lines · 31 trains · estimated from BART's stop times", and the trains counted are the drawn lines' (from the view's vehicles, each of which carries its line), not the system's total (`cardWords.ts` › `cardNote`, `words.ts` › `systemNote`). The status line under the cards (`setStatus`) keeps its sentences as they are (call).
5. **The geographic map follows.** A line switched off is not drawn: its stroke and name (`network.ts` › `lineFeatures`), its trains (`trainLayers.ts`, by each vehicle's `line`), the dots it gives a solo system's stations (`soloStops.ts`), and a station only it serves (`stopFeatures`). A line's own colour still needs its system on alone, as now: the rule counts systems, not lines. Bay's framing still fits the systems that are on, not the lines (call). The Area's chips stay one for each system.
6. **The Lines view follows**, where WP30 has merged: a line switched off loses its stroke, its name and the stops only it serves; a trunk at the whole network size names only the lines drawn; a join left with one system's lines becomes that system's stop.
7. **A picked train on a line switched off is let go**, with one polite line that says so. Switching its whole system off does the same; if it doesn't today, it does after this.
8. **On the map first.** In the Bay pane (`bay.tsx`) the order becomes: the picked card, On the map, "Caltrain trains now" with its key and its positions line, the stations. Where focus goes when a pick is let go (`data-after-pick`) doesn't change. The Area pane is unchanged.

## Rules that hold

- Real buttons with `aria-pressed`; 44px targets; nothing focusable that isn't visible.
- Colour never carries a line alone: every chip has its name.
- Motion: a chip's press Rolls its ground and words (the kit's); a line leaving or joining the map is drawn at once; nothing slides. Reduced motion: the same.
- `/map/`'s first script grows by no more than 500 B: the chips and `lineLabel` load with the Bay mode's lazy part or the map's, not the first script, and `e2e/map-modes.spec.ts` pins the side they are on.

## You own

- `apps/web/src/baymap/systems.ts`, `network.ts` (`lineFeatures`, `stopFeatures`), `trainLayers.ts`, `soloStops.ts`, `cardWords.ts`, a few lines of `words.ts`, `pane/OnTheMap.tsx`, `pane/OnTheMap.module.css`, `pane/systemKeys.tsx`, `bay.tsx`, a few lines of `islands/BayMap.tsx` and `controller.ts`, and their tests
- `packages/ui/src/components/SystemCard/**` only if it needs the place for the chips
- `apps/web/e2e/map-line-switches.spec.ts` (new), and the cases in `e2e/map-pane.spec.ts` the new order changes
- `docs/map.md` › Systems, `docs/kit.md` if the kit changed, `docs/handoff/line-switches.md`

## Milestones (one commit each, one PR at the end)

1. The state and the rule that keeps the two switches in step, with its tests.
2. The chips in the cards, the card's words, the kit's change if there is one.
3. The geographic map follows: strokes, trains, stops, a pick let go.
4. The Lines view follows, if it is on `main`.
5. On the map first.
6. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green, `pnpm ds:build` green if the kit changed; `/map/`'s first script before and after, in the PR.
- [ ] Unit tests pin the rule from every starting state: all on, some off, the last line off, a line on from a system off, the system's own switch from each, the usual systems; storage that is blocked, odd, or names a line the data has lost; the card's words with some lines off; `lineFeatures` and the train layers leaving a switched-off line out.
- [ ] Browser tests at 1440×900 and 390×844, both themes: BART's card open shows six chips pressed; Green off leaves five lines drawn, no Green train, the card saying "5 of 6 lines"; the other five off one by one switches BART off; Green on from there switches BART on with Green alone; BART's own switch then gives all six; a reload keeps the set; the pane's order is the picked card, On the map, the trains, the stations.
- [ ] With the keyboard alone: from the Systems switches into BART's card, a line off and on, every step visible; a screen reader hears each chip's name and state.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with a card open and some lines off.
- [ ] Checked on the PR's Pages preview on a phone: the ferries' twelve chips in the sheet at half and full.
- [ ] `docs/map.md` › Systems says how the two switches agree and where the lines are kept; `docs/handoff/line-switches.md` from the template, with a card open in both themes at both sizes, every (call) it built and every difference from board 87.

PR titled "map: a switch for every line, in step with its system's", closing #270. Don't republish the Design System.
