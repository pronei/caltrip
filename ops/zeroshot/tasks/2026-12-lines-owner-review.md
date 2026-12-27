> A past task, kept as it was run. The briefs, notes and handoffs it names are deleted; read them in git at `7fd459f` (`git show 7fd459f:<path>`). The map's specs are now in `docs/map/`.

The owner looked at the finished Lines view on 2026-12-15 and asked for seven changes, then a pass of visual polish. Build them on this branch, which holds the whole Lines run (the kit's Chip, WP30, WP32, WP31, their handoffs). The owner opens one pull request from it by hand.

Read `CLAUDE.md` first (Runtime and commands, Component rules, Data honesty), then `docs/handoff/lines-run.md` and the three handoffs it names for what was built and where, and `docs/map.md` › Lines. The design is `docs/design/lines-view/` (board 29 is its spec). **The owner's points below are newer than the canvas, the notes and the briefs, and win where they differ**; each such place is said in the handoff.

## Stage 1: the owner's points, in this order

1. **Lines comes before Bay.** The shortcut control reads "Lines, Bay, Area, Station" (`islands/BayMap.tsx`, where the order is set). The owner's reason: zooming in on Bay leads to Area, so those two belong side by side. `/map/` is still the Bay, and every address is unchanged.
   Done when: the control, its tests and `docs/map.md` have the new order at 390px and 1440px; nothing else about the four views moves.

2. **A close mark, not words, lets a pick go.** The station's card says "Let it go" (`baymap/lines/StationCard.tsx`) and a train's says "Stop following" (`baymap/pane/Picked.tsx`). Both become one close button in the card's top corner: a cross icon in a 44px target, named for a screen reader ("Close Millbrae's card", "Stop following train 133"). Escape still lets a pick go, focus goes where it went before, and the polite line that says a pick was let go is unchanged. The phone's glance line that says "Open the sheet to stop following it" is reworded to match.
   Done when: neither card has the words as a visible button; the cross is there in both themes with its name; the keyboard path and the browser tests for letting a pick go pass, reworded where they named the old buttons.

3. **Ferries stop crowding the diagram.** With ferries switched on, the feed's long terminal names sprawl over the Bay at the Lines size. Two changes, in the drawing and its rules, not in the network file:
   - At the Lines size a ferry terminal is named only if it is a connecting station (the San Francisco Ferry Terminal); the others are marks without names until the Every stop size. At Whole network it is as now.
   - A ferry terminal's name is shortened by one tested rule wherever the diagram and the strip show it (drop "Ferry Terminal", "Terminal" and "Dock" where what is left still names the place and is unique among terminals; the full name stays the accessible name). Say in the handoff exactly what the rule drops and list the fifteen names before and after.
   Then look at the whole diagram with all six systems on, at each size in both themes, and fix any name that still touches a stroke or another name; the test that estimates name boxes holds with ferries on.
   Done when: with ferries on at the Lines size no ferry name except a connecting terminal's is drawn, no name overlaps another or crosses a stroke at any size, and the handoff has the before-and-after list.

4. **The diagram can be dragged.** On Lines a pointer drag pans the region (a grab cursor, grabbing while it moves), beside the wheel, the arrow keys and a finger, which stay as they are. A drag that moves less than a few pixels is still a click, so marks, trains and line names stay pickable; a drag never selects text. The scrollbars are hidden on the region (it still scrolls and is still one tab stop that the arrow keys scroll). Under reduced motion nothing changes, since a drag is direct.
   Done when: a browser test drags the diagram and the scroll position follows; a click on a train still picks it; the keyboard still scrolls; no scrollbar is drawn at 1440px.

5. **No card on hover for a system.** In "On the map" a system's key no longer shows when a pointer rests on its card (the kit SystemCard's "peek"). A card opens only when it is pressed, and closes the same way. This is a kit change in its own commit: the peek state and what serves it go, with the README, `preview.html` and tests; the hint "point at one, or open it, for its key" in the pane is reworded.
   Done when: resting a pointer on a card shows nothing new, at any width; pressing it opens it; the kit's tests and the map's browser tests say so.

6. **One key for every system, outside the cards.** Each system's legend (what its marks mean: `baymap/pane/systemKeys.tsx`, the kit's MarkKey and Legend) leaves the cards and becomes one card, "Key", under the system cards. It shows the marks of the systems that are switched on, grouped by system in the cards' order, and changes as systems are switched on and off; with none on it says so in a sentence. An opened system card then holds its line chips (and, for Caltrain with one line, nothing to open: its card has no disclosure). Without script the Key lists every usual system's marks in plain markup.
   Done when: no system card holds a legend; the Key card follows the switches in a browser test; a screen reader hears it as one named group; `docs/map.md` › Systems says where the key is.

7. **Two tabs in the pane.** Under the picked card (a train's or a station's, when there is one), the Lines pane has two tabs: "On the map" (the system cards with their switches and line chips, the Key, the roads switch) and "Line" (the line chooser and the strip, as they are now). Real tabs: a tablist of two tabs with their panels, arrow keys between them, one panel shown. "Line" is shown first; choosing a line on the diagram, a line's chip in the strip or a pick that belongs to a line shows "Line"; the choice of tab is not stored. It is the same in the phone's sheet. The Bay and Area panes are unchanged, except for points 5 and 6. Use a kit component if one fits the tab pattern (look at `SegmentedControl` and `TabBar`); if neither does, say why and build it in the pane.
   Done when: the two tabs are there at 390px and 1440px in both themes, a keyboard reaches every control in the shown panel and none in the hidden one, picking a train from the diagram shows its row in "Line", and axe is clean with each tab shown.

Not in this round, and why: swiping the phone's sheet up and down. It is WP27 (#247), a package of its own, and the owner has not asked for it here.

## Stage 2: visual polish

Stage 1 is accepted when this starts. Look at `/map/lines/` and its pane as a rider would, against the boards in `docs/design/lines-view/` (4 to 22 for the view, 23 and 24 for the diagram's parts, 26 for the strip, 27 for the chips), and fix what reads badly. Likely places, none of them required: names close to strokes or to each other with several systems on; the zoom and panel buttons sitting on top of names at the diagram's right edge; the two tabs, the Key card and the close marks added in stage 1, which no board drew; the strip's rows; spacing and alignment in the pane at 390px. Polish is small and visual. It changes no behaviour, copy, data, address or accessible name, adds no dependency, and breaks no test; a test may change only where it pins a measurement the polish moved, and the handoff says so.

## Rules for both stages

- Nobody in the run pushes, opens or comments on a pull request or an issue. The lines in `CLAUDE.md` about one package per thread and a pull request per package do not apply.
- **This machine:** the owner's Mac. Node here is 24.23 and the repository pins 26: pnpm warns "Unsupported engine" and `pnpm build && pnpm check` pass. Do not change `.nvmrc`, `engines` or `packageManager`. Run `pnpm install --frozen-lockfile` once if `node_modules` is missing. There is no 511 key and none is needed: do not run the data scripts that fetch, or `pnpm live:dev` with a key.
- **Browser tests** need the build CI's `e2e` job makes: `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build`, then `pnpm --filter @caltrip/web e2e`. Never trust port 4321: set `E2E_PORT` to 4401 as a writer, 4411 as the code review, 4412 as the acceptance review; `pnpm qa:browser` finds its own port. Stop every server you start, by its process id.
- **The gate** runs before every review (`pnpm install --frozen-lockfile`, `pnpm build`, `pnpm check`, then the `e2e` build) and leaves `apps/web/dist/` as that build; its result is `gateFeedback`. **Reviewers do not build**: two run at once and two builds in one checkout corrupt each other. Where your instructions say `pnpm build && pnpm check`, `gateFeedback` stands for it; run unit tests, `pnpm --filter @caltrip/web e2e` on your port and `pnpm qa:browser` against the build that is there.
- Pictures you take to look at go into `apps/web/qa-output/` or outside the checkout; a picture is committed only under `docs/handoff/<package>/`.
- `ops/zeroshot/` is the run's own and nobody in the run changes it. Generated files (`packages/ui/src/tokens/tokens.css`, `packages/data/generated/**`) change only through their sources. No new dependency. Never commit `dist/`, `.astro/` or `node_modules/`. Do not republish the Design System.
- `/map/`'s first script is close to its 70 KB cap, and `pnpm check` holds it; the tabs, the Key and the drag load with the modes' lazy parts where they can.
- A "Done when" that needs a real phone, the pull request's preview or the owner is listed as not checked here, never as met.

## Write down

`docs/handoff/lines-owner-review.md` from `docs/handoff/TEMPLATE.md`: each of the seven points, what was built and where, every place it overrides the canvas or a brief, each "Done when" and whether it is met, the ferry names before and after, and what stage 2 changed with a before and an after picture of each change under `docs/handoff/lines-owner-review/`. `docs/map.md`, `docs/kit.md`, the three Lines handoffs and `docs/handoff/lines-run.md` (the draft of the pull request's description) are edited to stay true.
