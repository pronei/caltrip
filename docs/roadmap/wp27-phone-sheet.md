# WP27 Map: the phone's sheet, easier to use

Labels: `map`, `kit`, `screen`, `a11y`. Branch: `thread/phone-sheet` from `main`. Agent: any; it needs a real phone at the end. Issue: #247.

You are one thread making the map's bottom sheet behave the way a thumb expects. The owner's report: the phone's Systems button opens the sheet and can't close it; and the sheet in general wants refining. Today its height changes only by its handle, a button that steps peek → half → full → peek; it can't be dragged, and half back to peek takes two presses by way of full. Read `CLAUDE.md` (Component rules, Motion), `docs/map.md` › The sheet, `packages/ui/src/components/Sheet/README.md`, `docs/handoff/map-pane.md`, and the design: [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](../superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md) › note 3. The Systems button is the owner's; the other five changes are the notes' (call)s: build them as written and name each in your handoff.

**The design is drawn:** `docs/design/map-pane/`, board 96 (the sheet mid-drag with the three heights marked, the handle's four states, Systems opened and closed, both themes) and the spec on board 97 (The sheet, Motion). Boards 11 to 28 and 62 to 65 still say how the sheet looks at each height. One thing the board adds to the list below: the handle becomes a 44 × 5 grip in `ink-3` (`ink-2` under a pointer, `ink` and 56px wide while held), where it was 36 × 4 in `border`.

**Depends on:** WP29 merged: it does #241 and #239's items in `Sheet.tsx` and `Sheet.module.css` (the move to full that animates, a peeking sheet and the keyboard), and this builds on them. WP25 (#232) puts a station's card in this sheet and raises it on a pick, and WP31 puts the Lines view's strip in it (WP26, #236, which was to add lists to it, was withdrawn on 2026-12-13); whoever merges second rebases.

## What to build

1. **The Systems button is a toggle** (`apps/web/src/islands/BayMap.tsx` › `toSystems`): `aria-expanded` and `aria-controls` the sheet.
   - Sheet at peek: it opens to half at the systems' heading with focus there, as now.
   - Sheet at half or full with the systems' heading in view: it lowers the sheet to peek and focus stays on the button.
   - Sheet up but showing something else: it brings the systems into view, moves focus to their heading, and stays expanded.
   - Its count ("Systems · 5 of 6") and its name are unchanged.
2. **The handle can be dragged** (the kit, `Sheet.tsx`, persistent bottom sheets with `onHeightChange` only; its own commit with the README and `preview.html` updated).
   - Pointer events on the handle and the header (at peek, the glance button). The sheet's top follows the pointer between the peek height and full. A move of under 8px is a press, and steps as now.
   - Let go, it settles on the nearest of the three heights by where its top is, or the next one in the direction of travel when it was moving faster than 0.5 px/ms *start*, and calls `onHeightChange` once.
   - From where it was let go to where it settles is the Doors motion, its length from the distance (`brake`); under reduced motion it is simply there.
   - Only the handle and header drag. The body scrolls as now; a scroll never changes the height.
   - `touch-action: none` on the handle and header only, so the page behind doesn't scroll with the drag. Pointer capture, and a cancelled pointer settles as a let-go.
3. **The handle's step remembers its direction**: peek → half → full, then full → half → peek. At half its name says the step it will take ("Show the whole sheet" on the way up, "Show less of the sheet" on the way down). A drag sets the direction too.
4. **A tap on the empty map lowers the sheet** from half or full to peek (`controller.ts`'s tap, where nothing was hit). A tap that picks something does what it does now. Dragging or pinching the map leaves the sheet alone.
5. **The body starts at its top when what it shows changes**: Bay to an Area and back, a new pick or a pick let go. A height change alone keeps the scroll. Don't fight `toTopOfList` and `revealRef`, which place a heading or a row on purpose.
6. **The sheet says its height** when it changed without focus moving, that is, by a drag, the Systems button's close or a tap on the map: one polite status line, "Sheet half open", "Sheet fully open", "Sheet closed to its two lines". The handle's own press says nothing extra: its name changes.

## Rules that hold

- Nothing depends on a drag (WCAG 2.5.7): every height is reachable by the handle's button and the keyboard.
- The sheet stays non-modal at every height, and the keyboard rule of #237 stands: at half, Tab reaching below the fold opens it fully.
- From 900px there is no sheet: nothing here changes the desktop's pane or its button.
- Figures never fade; nothing bounces: the settle is a brake, not a spring.

## You own

- `packages/ui/src/components/Sheet/**` (the drag, the step's direction), its tests in `packages/ui/test/`, `docs/kit.md` › Sheet
- `apps/web/src/islands/BayMap.tsx` (the Systems button, the sheet's state, the status line), `apps/web/src/baymap/controller.ts` (the empty tap), `BayMap.module.css`, and their tests
- `apps/web/e2e/map-sheet.spec.ts` (new), and the sheet's cases in `e2e/map-pane.spec.ts`
- `docs/map.md` › The sheet, `docs/handoff/phone-sheet.md`

## Milestones (one commit each, one PR at the end)

1. The Systems button as a toggle, with its browser test.
2. Kit: the handle's drag, with README, preview and tests.
3. Kit: the step's direction.
4. The empty tap, the body's scroll, the status line.
5. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green, `pnpm ds:build` green; `/map/`'s first script no larger than `main`'s by more than 500 B, the figure in the PR.
- [ ] Kit tests pin: where a let-go settles for a slow and a fast drag from each height in each direction; a move under 8px is a press; a cancelled pointer; the step's order up and down and its name at half; under reduced motion no transition is set.
- [ ] Browser tests at 390×844 (touch emulation, both themes): Systems opens to half at "On the map" and a second press returns to peek with `aria-expanded` false and focus on the button; a drag of the handle from peek to the middle of the screen settles at half, one to the top at full, a short flick down from full at half; a tap on empty map at half lowers to peek and a tap on a train still picks it; Bay to an Area starts the body at its top; the status line says each height once; the handle steps peek, half, full, half, peek.
- [ ] With the keyboard alone at 390×844: every height by the handle; Tab at half below the fold still opens the sheet fully.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at each height in both themes; at 1440×900 `e2e/map-pane.spec.ts` passes unchanged.
- [ ] Checked on the PR's Pages preview on a real phone, iOS Safari and Android Chrome if both are to hand (say which): the drag doesn't scroll the page or pull to refresh, and the sheet never jumps when let go.
- [ ] `docs/map.md` › The sheet describes the toggle, the drag, the step and the tap; `docs/handoff/phone-sheet.md` from the template, with a short screen recording or frame sequence of the drag, each (call) it built, and how a half sheet looks when its content is shorter than half the screen (the notes' open question).

PR titled "map: the phone's sheet drags, and Systems closes what it opened", closing this issue. Don't republish the Design System.
