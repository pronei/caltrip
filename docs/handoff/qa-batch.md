# Handoff — `qa-batch` thread

Small fixes from the QA pass (#127): ten issues, each a file or two. Delete at the end of the pass once the specs carry what is still true.

## Shipped
- **#152** `packages/ui/src/components/Button/Button.module.css`: `size="sm"` stays 40px to see and gets a 44px hit area (`::before` at `--ct-target`), as the README already said. Covers Plan's "Ride the N", StationBar's "Show trains", Ride's replay and Timetable's PDF buttons.
- **#151** `apps/web/src/islands/PlanDetail.tsx`: the open row's detail no longer has `ct-fade`; its figures swap at once.
- **#144** `apps/web/src/islands/PlanIsland.tsx`: `fmt` wraps minutes into 0–1439, so a late train from before midnight reads 11:57 PM after midnight, not "-1:-5 AM".
- **#134** `apps/web/src/islands/PlanIsland.tsx`: the Cadence card is `ct-js-only` outside the scenario (it needs the rider's clock).
- **#133** `apps/web/src/components/StationBar.*`: From is pinned to column 1 and To to column 3, so they stay equal when the swap button is hidden. `ui/station-picker` makes the same change with the same class names.
- **#166** `apps/web/src/islands/StationSearchIsland.tsx`: stations match through `fold()` like places, so "san josé" finds San Jose Diridon. `@caltrip/data` exports `./places/match` so the island doesn't take the package index.
- **#132** `apps/web/src/map/sheets.tsx`: "Loading the timetable…" is `ct-js-only`, with a `ct-nojs-only` twin that says what needs script and links to `/timetable`.
- **#138, #139** `packages/ui/src/components/InfoTip/InfoTip.tsx`: Escape closes the panel wherever focus is (a hover-opened one too, WCAG 1.4.13); a keyboard click (Enter or Space, `detail` 0) toggles what the reader hears, so the first Enter after focus opened it closes it. A pointer click still pins. Tests in `packages/ui/test/infotip.test.tsx`; README and `docs/kit.md` updated.
- **#160** `services/live/cmd/live/main.go`: `PER_KEY_PER_HOUR` of 0 or less is refused at start-up (`perKeyPerHour`, tested in `main_test.go`); `services/live/README.md` says so.

## Stubbed or deferred
None.

## Deviations from the spec
None. `docs/kit.md` and the InfoTip README now say that Enter or Space on an open panel closes it, and that Escape works wherever focus is.

## Known bugs and rough edges
- On the map's platforms sheet without script, the subtitle and the "Boarding now" line both say what needs script.

## Noticed outside scope
Left open from the QA pass: #161 (poll-interval docs), #165 (LineStrip alert labels, not reachable yet), and the Plan and live logic issues (#141–#150, #153–#159).
