# WP28 Now: the StationPicker in both places, and each train once

Labels: `screen`, `a11y`, `perf`. Branch: `thread/now-picker` from `main`. Agent: any, the cheapest. Issues: #169 and #167.

You are one thread finishing two small things on Now. Its two station choosers still use native selects where Plan and Timetable use the kit's StationPicker (#169), and at 1440×900 the hero's train is listed again on the board beside it (#167). The owner ruled on both on 2026-12-07. Read `CLAUDE.md`, `docs/screens.md` › Now, `docs/kit.md` › StationPicker, `docs/handoff/station-picker.md`, `docs/handoff/once-and-brand.md`, the design for the picker's places, [`docs/design/station-picker/`](../design/station-picker/README.md) board 13 ("The three places it lives") and board 14 (the spec), and [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](../superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md) › note 4.

**The owner's rulings.**
- #169: "Ignore the script budget for now, raise it and we shall circle back to it later." Now's first script may grow by what the two closed fields cost. `pnpm check`'s 70 KB ceiling is far off (Now is about 31 KB gzip) and stays as it is; what is relaxed is the roadmap's D2 promise that no page grows by more than 2 KB.
- #167: "I think it's better to not repeat it." The board leaves out the hero's train.

**Depends on:** nothing unmerged. No kit change is expected: the StationPicker is used as Plan uses it. If one is needed, it goes in its own commit with the README and `preview.html`.

## What to build

1. **The saved-trip form** (`apps/web/src/islands/SavedTripIsland.tsx` › `Empty`, "Save the trip you ride most"): the two native selects become the kit's StationPicker closed fields, with the swap button between them as on Plan's bar. The open list stays the lazy chunk it is, fetched when the page is idle. On a phone the list expands in place, as board 13 shows for this form. Without script the native selects remain, as the picker's `native` fallback gives them.
2. **The desktop Plan a trip card** (`apps/web/src/pages/index.astro`, the `.plan-form` GET form): it is server-rendered with no island, so it gains a small one for the two fields and the swap button. The form still GETs `/plan?from=…&to=…` and works without script as it does today (the selects in the server's HTML until the island is there, with no change in the card's height when it takes over: measure it, CLS 0 on the card).
3. **The board leaves out the hero's train** (`apps/web/src/islands/NowDeskIsland.tsx`, where the rows are sliced): the hero's train, by train number and scheduled time, is dropped before the first four are taken, so the board shows the next four after it. When the hero has no train (no saved trip, service over), the board is as now. The board's heading and its source line don't change.
4. **Say what Now costs.** Run `pnpm --filter @caltrip/web size --json` on `main`'s build and on yours, and put Now's first script before and after, gzip, in the PR and the handoff. In `docs/roadmap.md` › Decisions, add to D2's row: relaxed for #169 on 2026-12-07, with the figure. Open one issue, labelled `perf`, "Now's first script: come back to it after #169", with the two figures and where the weight is; that is the owner's "circle back".

## You own

- `apps/web/src/islands/SavedTripIsland.tsx` and its CSS, `apps/web/src/pages/index.astro` (the card), a new small island for the card's fields in `apps/web/src/islands/`, `apps/web/src/islands/NowDeskIsland.tsx` (the rows), and their tests
- `apps/web/e2e/station-picker.spec.ts` (Now's cases)
- `docs/screens.md` › Now, the D2 row of `docs/roadmap.md`, `docs/handoff/now-picker.md`; in `docs/handoff/once-and-brand.md`, nothing: it was right

## Milestones (one commit each, one PR at the end)

1. The board without the hero's train, with a unit test.
2. The saved-trip form's pickers.
3. The Plan a trip card's island.
4. Browser tests, the figures, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` green; `pnpm qa:browser --routes /` green at both sizes in both themes.
- [ ] A unit test pins: with the hero on the 526, the board's four rows don't include it and are the next four; with no hero train, the board is the first four.
- [ ] Browser tests: at 1440×900 no train number appears in both the hero and the board; the card's From opens the picker, a station chosen and Plan pressed lands on `/plan/` with that pair; the swap button swaps; at 390×844 the saved-trip form's list expands in place and a pair can be saved; with script off both forms still submit; no layout shift on Now when the islands hydrate (a `layout-shift` observer in the test, 0 for the card and the form).
- [ ] With the keyboard alone: both pickers open, filter, choose and close, focus returning to the field.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean on `/` at both sizes in both themes with a picker open.
- [ ] The PR gives Now's first script before and after; D2's row says so; the come-back issue is open and linked.
- [ ] `docs/screens.md` › Now says the board never repeats the hero's train and names the pickers; `docs/handoff/now-picker.md` from the template with screenshots beside board 13.

PR titled "Now: the StationPicker in both places, and each train once", closing #169 and #167. Don't republish the Design System.
