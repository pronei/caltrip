# WP10 Plan: each train opens to its own details, with live status

Labels: `screen`, `kit`, `live`, `enhancement`. Branch: `thread/plan-detail` from `main`. Agent: any.

On Plan every option is a `<details>` that opens to the same sentence ("Tap on with Clipper at … before you board, and tap off at …") and sometimes a "Ride the 513" button (`apps/web/src/islands/PlanIsland.tsx`, the `.detail` block). Nothing in it is about that train. Plan is also schedule-only: the live service's delays never reach it (`docs/handoff/live-in-app.md` › Stubbed or deferred). After this package a row opens to what is true of that train and nothing generic. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/screens.md` › Plan, `docs/live-service.md`, `docs/handoff/live-in-app.md`, and the READMEs of `StopsDisclosure`, `DelayTag`, `AlertCard` and `Provenance`.

**Depends on:** nothing; start now. Rebase on `main` before the PR. WP9 adds an InfoTip to the Cadence card's heading row in the same file; leave that row alone.

## Where `main` is (2026-11-17)

- **Islands run on Preact compat** (#97); the kit still builds and tests on React 18 and 19. Check island behaviour in the built app, not only in kit tests.
- **Script:** `pnpm check` fails any page over 70 KB gzip (`script-size --max 70`). Pages sit at 14–28 KB (`/map` 43); keep each page you touch within 3 KB of its size on `main` and put the before/after table in the PR.
- **Layout shift is fixed and gated** (#105): every page is under 0.05 and Lighthouse CI fails a preview that goes over. Read `docs/handoff/hydration-cls.md` first: what the HTML shows before hydration takes the space of what replaces it (sized placeholders, `main.screen-tall`, `.ct-first-screen`). Anything you add follows that pattern; say your pages' CLS in the PR.
- **Motion:** use the grammar from #92 (Arrive, Depart, Glide, Roll, Signal, Carry; `packages/ui/src/components/motion.css`, `docs/handoff/motion.md`). Figures never fade.
- **Place search shipped** (#102) and SavedTrip carries the service's `stale` flag (#104).
- **Plan's placeholders changed in #105:** the options' placeholder is 600px with five Skeleton cards, the Cadence card's loading line is 28px, and the page preloads the default origin's schedule file. Rows that now open to more content must not move the page before a rider opens one; keep the first row's default-open height inside the placeholder or stop opening it by default, and say which.
- **WP13 owns the effect that reads `?from=` and `?to=`** in `PlanIsland.tsx` (#100, a lone end). Leave it alone.

- **Plan's repeats are yours** (audit, 2026-11-17; WP14 has the rule: a fact once per screen). The "next hour" strip's label lists the same three times as the first rows under it: give the strip a label that adds something ("3 trains in the next hour", or the gap) or drop the card. The source line says "From the published timetable. Times are from the published timetable…": say it once.

## What goes in a row (owner defaults; change them in a comment before you start)

Closed row, as now, plus live status:
- Service badge, train number, duration, depart → arrive, the duration bar.
- **Live from 511 when it has the train:** the `DelayTag` ("4 min late", "On time"), "Departed" or "Cancelled" in words. A cancelled train stays in the list, struck through with the word, and is skipped by "first to arrive". The bar's delay extension is drawn only from a real delay.
- The fare leaves the rows (it is the same on every one) and moves to one line above the list with the Clipper sentence: "$8.50 with Clipper · tap on at Palo Alto, tap off at San Francisco".

Open row, per train:
- **Its stops between the rider's two stations, with times** (`StopsDisclosure`'s list, already open: the row is the disclosure). Say how many stops and, for Express and Limited, that it skips the rest ("3 stops · skips 9").
- **Where it runs:** "From San Francisco · to San Jose Diridon" (the train's own origin and terminus), so a rider knows whether it starts here.
- **How it compares:** one line where it's true: "First to arrive", or "Leaves 6 min later than the 513, arrives 11 min earlier".
- **Alerts from 511 that name this train or either station**, as compact `AlertCard`s. None: nothing is shown (no "no alerts" filler per row).
- **Where it is now**, when 511 says: "Left Millbrae at 5:48 PM" or "2 stops away" from the trip's stop statuses; nothing when unknown.
- "Ride the 513" stays as the action.

Not shown: tracks or platforms (511 doesn't publish them; they are illustrative in the fixture and stay scenario-only, labelled), crowding, bike-car position, anything else with no source.

## You own

- `apps/web/src/islands/PlanIsland.tsx` and its CSS (except the Cadence card's heading row), `apps/web/src/pages/plan.astro`
- `apps/web/src/lib/trips.ts` (`planFor` and its types); `apps/web/src/lib/board.ts` only to export what you reuse
- `packages/data/src/gtfs/pair.ts` and its tests if the pair query must return the stops between and the train's origin and terminus
- `packages/ui/src/components/StopsDisclosure/**` and `DelayTag/**` only for a missing prop (own commit, README and `preview.html` updated)
- `apps/web/test/plan.test.ts` (new)
- `docs/screens.md` › Plan, `docs/handoff/plan-detail.md`

## Milestones (one commit each, one PR at the end)

1. **Data.** `planFor` returns, per option: the stops from origin to destination with their scheduled times, the count of stations passed without stopping, and the train's first and last station. All from the origin's `/schedule/<id>.json`; if the file lacks something, extend the generator in `packages/data` rather than fetching another file per row. Vitest against the whole-schedule queries for San Francisco → Palo Alto on a weekday evening and a Saturday, and for a pair an Express skips.
2. **The open row.** Stops, where it runs, the comparison line. Works with the scenario build (fixture options, labelled illustrative as now) and without script (`DayTimes` in `<noscript>` is unchanged).
3. **Live.** After hydration, subscribe with `useLive<StationView>(pair.from)`: one stream covers every row. Match a departure to an option by train and scheduled instant (as `lib/board.ts` `liveBoard` does). Show delay, departed, cancelled; re-sort nothing (the order stays by scheduled departure) but update "first to arrive" from expected arrival where 511 gives one. Alerts: the view's alerts whose `affects.trainNumbers` include the train or whose `stationIds` include either end. LiveDot with the service's `stale` flag and age under the list; Provenance: "Times are the published timetable; delays and alerts are from 511." A device's cached copy shows stale, as on Now. No live service or offline: the rows are schedule-only and say so once.
4. **Where it is now.** Only if it fits without a stream per row: open rows may subscribe to that one train's trip topic while open (`<details name>` keeps one open at a time) and unsubscribe on close. If that takes `/plan/` more than 3 KB over `main`, drop this milestone and say so in the handoff.
5. **Fare and Clipper line** above the list; remove them from the rows. Screen-reader text for a row reads in order: service, train, departs, arrives, duration, status.
6. **Specs and handoff.**

## Done when

- [ ] Two different rows opened side by side in screenshots show different content, and nothing in an open row is identical across all rows except the Ride button.
- [ ] Against `pnpm live:dev` (replay): a late train shows its delay on the row and the bar, a cancelled one says so, and stopping the service turns the dot stale without removing the schedule.
- [ ] A production build shows no fixture delay, track or alert (`apps/web/scripts/honest.mjs` clean); no timetable value is invented.
- [ ] `/plan/` first script within 3 KB of `main`, and its CLS still 0 as on `main`: a row's status and delay have their space before live values arrive. Table in the PR.
- [ ] `pnpm build && pnpm check` green (`pnpm ds:build` if the kit changed).
- [ ] Screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of `/plan/` closed, with a row open, live, stale and offline, at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] `docs/handoff/plan-detail.md` from the template.

PR titled "plan: each train opens to its own stops, status and alerts", closing this issue.
