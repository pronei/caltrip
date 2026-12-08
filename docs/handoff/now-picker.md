# Handoff — `now-picker` thread (WP28)

Now's two station choosers use the kit's StationPicker, as Plan and Timetable do (#169), and the board beside the hero no longer lists the hero's train (#167). Design: StationPicker canvas, board 13 (`docs/design/station-picker/13-Places.png`).

## Shipped
- `apps/web/src/lib/board.ts` `deskRows` (+ `board.test.ts`): the board's rows are the trains still to leave in the trip's direction, without the hero's train (number and scheduled time), then the first four. `NowDeskIsland.tsx` works the hero out with `heroAt` (lazy, with the board) and passes it in. No hero train: the first four, as before.
- `apps/web/src/islands/StationFields.tsx` (+ CSS): From, swap, To as on Plan's bar, with hidden inputs after hydration so a GET form submits the pair.
- `SavedTripIsland.tsx` › `Empty`: the saved-trip form uses `StationFields`; it takes `PICKER_STATIONS` as `stations`.
- `islands/PlanCardIsland.tsx` (+ CSS), `pages/index.astro`: the Plan a trip card is an island (`client:media="(min-width: 960px)"`, the card is hidden below it). Its server HTML is the same native selects; the form height is 122px before and after hydration.
- `e2e/station-picker.spec.ts`: Now's cases (17 tests in all): no train in both hero and board; card From opens, a station chosen and Show trains lands on `/plan/` with the pair; swap; keyboard only; saved-trip form on a phone; axe with a picker open (both sizes, both themes); layout shift inside the forms (0); card without script.
- Docs: `docs/screens.md` › Now, D2's row in `docs/roadmap.md`.
- Screenshots in `docs/handoff/now-picker/`: `now-<width>-<theme>-card|form[-open].png` beside board 13; `home-*` from `pnpm qa:browser --routes /`.

## Now's first script (D2)
`pnpm --filter @caltrip/web size --json`, route `/`, gzip: **32,838 → 35,751 bytes (+2.9 KB)**; framework 8,707 both, app 20,985 → 23,898, inline 3,146 both. Ceiling 70 KB untouched. Come-back issue: #250.

## Stubbed or deferred
- Reversing direction with motion (boards 15–21) stays out of WP28 (two of its questions are the owner's).

## Deviations from the spec
- Brief: "without script the native selects remain" for the saved-trip form. The form is client-rendered only (the server HTML holds the loading card and the page's `<noscript>` day list), so it never had a no-script state; only the card does, and it is tested. The picker's own native fallback (list can't load) still applies.
- Brief: "on a phone the list expands in place". The form is not in a dialog, so it opens the kit Sheet as on Plan (board 13 §3's in-place expansion is for a form inside a dialog, and this one isn't in a dialog; `docs/handoff/station-picker.md` says the same).
- Milestones 2 and 3 are one commit.
- The card's pickers have no "Saved trip" shortcut (the card's default pair is the saved trip) and the form's neither.

## Known bugs and rough edges
- `changeAt` and the swap rule in `StationFields` are copied from `components/StationBar.tsx` (it is outside this package's paths). One shared module would remove ~25 lines; noted on #250.

## Noticed outside scope
- None new.
