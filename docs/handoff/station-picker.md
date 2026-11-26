# Handoff — `station-picker` thread

The StationPicker from the design canvas (https://claude.ai/artifact/QJu2j8LeK11HL5UP7nDyqX, private to the owner), built in the kit and used in the station bar on Plan and Timetable.

## Shipped
- `packages/ui/src/components/StationPicker/`: `StationPicker.tsx` (the closed field, a `<button aria-haspopup="dialog">` named by its label and station; the native `<select>` with `native`, and if the open list can't load) and `StationPickerOpen.tsx` (its own chunk: the list in the kit's Sheet below 960px, a popover from 960px; the combobox filter, Saved trip, Near you, the line on a rail of LineStrip's rings, zone marks, the change note). `README.md`, `preview.html` (Navigation group), two CSS modules. Exported from `packages/ui/src/index.ts`.
- `packages/ui/test/stationpicker.test.tsx`: 14 tests (native select, sheet and popover focus, filtering on word starts and short names, place search on no match, the other end's row, unserved stations, the keyboard map, a letter opening the filter, the change note, Saved trip, Near you found and refused).
- `apps/web/src/components/StationBar.tsx`: two StationPickers with the swap button between them on subgrid rows; the saved trip read from `caltrip.savedTrip`; `changeAt` from each station's `reach`; Near you through `lib/near-you.ts`, loaded on the tap; a status line that says what changed ("From is Millbrae.").
- `apps/web/src/lib/schedule.ts` `PICKER_STATIONS`: zone, Express flag, GTFS short name, position, `reach` (a bit per station a train runs to without a change, on any service day of the feed) and, for a station no train calls at, `unserved` ("No regular service. Palo Alto is 0.5 mi away.", the nearest station with trains in a straight line).
- `apps/web/src/lib/no-direct.ts`: `noDirect` moved out of the bar, so Now's saved-trip card no longer pulls in the bar and its pickers.
- `apps/web/e2e/station-picker.spec.ts`: 5 browser tests on Plan (sheet, popover and keyboard, place search, Stanford, no script).
- `docs/kit.md` (StationPicker), `docs/screens.md` (Plan's bar, the script budget line).
- Screenshots in `docs/handoff/station-picker/`: `plan-<width>-<theme>-<state>.png` (closed, open, filtered, nomatch, noscript) and `timetable-<width>-<theme>-closed.png`.

## Stubbed or deferred
- Now's desktop Plan a trip card (`pages/index.astro`) and the saved-trip form (`islands/SavedTripIsland.tsx`) still use native selects: #169. Both would add the closed field to Now's first script, so it needs the owner's call on the budget.
- The Design System artifact is not synced. `tools/design-system/README.md` says to publish from a clean `main`, and `CLAUDE.md` leaves republishing to WP6: the owner decides when.

## Deviations from the spec
- Spec (the canvas): the island reads the 31 stations from the `<option>` elements' `data-*`. Built: they arrive as the island's props, which are in the page's HTML like the options would be; no station data is in any script bundle either way, and props are what the islands already take.
- Spec: about 2 KB of script. Built: Plan's and Timetable's first script grew 1.6 and 1.7 KB gzip; the open list (4.0 KB) and the Sheet (1.5 KB) are a lazy chunk fetched once the page is idle, or by the first open.
- Spec: Tab closes the popover at once. Built: Tab moves through the filter, Clear and Use my location, then leaves the popover, which closes without a change (focus leaving it closes it).
- Spec: the active row's focus ring on open. Built: it shows once keys are used, while typing, or from the start when the field was opened from the keyboard; after a tap the list opens without it (screen readers follow `aria-activedescendant` either way).
- Spec: South County's change is said by rule. Built: where a trip changes comes from the feed (`reach`): the station both ends reach directly, an Express stop first, which is San Jose Diridon for South County. Tamien and San Jose Diridon have trains to South County and get no note.
- Spec: "a second Escape closes the dialog" for the picker inside a dialog. Not built: there is no such dialog (see #169).

## Known bugs and rough edges
- The kit Sheet has no scrim, so the page shows above a full-height sheet's 24px top gap (as for every full sheet).
- iOS doesn't focus a tapped button, so when the sheet closes the Sheet hands focus back to the page body rather than the field (the kit Sheet's return-focus, unchanged).
- Local builds ran on Node 24.22 (the repo asks for 26; Astro only needs 22.23): engines warning only.

## Noticed outside scope
- `apps/web/src/pages/timetable.astro` imports `formatTime` and `nowHHMM` without using them (two `astro check` hints, already on `main`).
