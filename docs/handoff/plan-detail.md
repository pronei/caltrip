# Handoff — `plan-detail` thread (WP10, #90)

Each Plan row opens to what is true of that train, and 511's delays, cancellations and alerts reach the rows. Screenshots (script and mock in "How it was verified"): [`plan-detail/`](plan-detail/).

## Shipped

**Data** (`packages/data`). `PairTrip` carries `origin`, `terminus` and `skipped` (`src/gtfs/pair.ts`); origin files record where each train started (`src/gtfs/origin.ts`, `origin` per train: +2–4 KB raw, +20–130 B gzip per `/schedule/<id>.json`). `skipped` counts the stations between the two that another train calls at that service day, so Stanford (no trains) and a weekday Broadway never inflate it: the 526 Express skips 7 between San Francisco and Palo Alto, the Locals 0. `test/pair.test.ts` checks it against an independent count, northbound origins (a train that began at Diridon or Tamien), and that an origin file answers like the whole schedule.

**Kit** (own commit). `StopsDisclosure` gains `listOnly` (no toggle: the row is the disclosure; the count is a plain line that names the list; nothing animates), `skipped` ("6 stops · skips 7") and an optional `durationMinutes`. README, `preview.html`, `docs/kit.md` and `test/surfaces.test.tsx` updated; `pnpm ds:build` green. Not republished (WP6).

**The island** (`apps/web/src`):
- `lib/trips.ts`: `optionsFor` (pure; `planFor` is it over the fetched file) returns each option's stops with times, `skipped`, `origin`, `terminus` and its scheduled instant; `PlanOption` and `PlanCadence` live here. The scenario page builds its options with the same function.
- `lib/plan.ts` (first script, small): `overlay` (511's delay and status over the rows, matched by train and scheduled instant as `lib/board.ts` does; which rows stay), `alertsFor`, `cadenceNote`, `departureFor`, `LATE_SLACK`.
- `islands/PlanIsland.tsx`: the rows, the status slot, the fare line, the foot (LiveDot, one Provenance line).
- `islands/PlanDetail.tsx` + `lib/compare.ts` + `lib/where.ts`: what a row opens to. A lazy chunk (3.2 KB gzip with StopsDisclosure and AlertCard), loaded once the options are there; with the scenario on it is in the page so it reads without script (a top-level `import()` behind the build-time `SCENARIO` constant, so a real build leaves it out of the first script).
- `pages/plan.astro`: the scenario's Provenance reworded to say the timetable once; the real build's Provenance moved into the island.
- Tests: `apps/web/test/plan.test.ts`, 28 tests.

**Axis labels (#110).** The first and last time labels on the shared axis were left- and right-aligned while the others centred, so with eight ticks "12:30" and "1:00" printed on top of each other ("12:301:00"). Every label is now centred on its tick (the axis' own 16 px margin holds half of the end ones): at 390 the labels span 15–372 px, with none touching and no horizontal scroll.

**Specs.** `docs/screens.md` › Plan (and Live, Script budget), `docs/data.md` (`PairTrip`, origin files), `docs/kit.md`.

## Script per page (gzip KB, `pnpm --filter @caltrip/web size`, against `main` @ `d9554db`)

| route | main | now | Δ | framework | app | inline |
| --- | --- | --- | --- | --- | --- | --- |
| `/plan/` | 22.5 | **24.7** | +2.2 | 8.5 | 13.1 | 3.1 |
| `/` | 27.9 | **28.5** | +0.6 | 8.5 | 16.9 | 3.1 |
| `/stations/` | 16.2 | **16.5** | +0.3 | 8.5 | 4.9 | 3.1 |
| `/timetable/` | 22.2 | **22.3** | +0.2 | 8.5 | 10.7 | 3.1 |
| `/stations/<id>/` | 22.0 | **22.2** | +0.1 | 8.5 | 10.6 | 3.1 |
| `/ride/<n>/` | 21.6 | **21.8** | +0.2 | 8.5 | 10.2 | 3.1 |
| `/alerts/` | 1.2 | **1.2** | 0 | 0 | 0 | 1.2 |
| `/map/…` | 43.3 | **43.6** | +0.3 | 8.5 | 32.0 | 3.1 |

`/plan/` grew by `useLive` (the live module it wasn't pulling before), LiveDot, Provenance and `lib/plan.ts`. Everything an open row needs is the lazy chunk above. The other pages grew 0.1–0.6 KB: `/` by `StopsDisclosure`'s new branch, `/stations/` by the pair code its search island bundles, the maps by a re-split of `TimeDisplay` into its own chunk. Largest page 43.6 KB.

## Layout shift and LCP

- **CLS, `/plan/`**, Playwright, 4× CPU slowdown, the page's clock set, at 375×667, 390×844, 430×932 and 1440×900 on Thursday 3:00 AM, 7:30 AM, 12:30 PM, 5:57 PM, 10:45 PM and 11:55 PM and Saturday noon and 11:30 PM: **32 runs, worst 0.0018**, 15 of them exactly 0. The only shifts are 0.0001–0.0018 on the Cadence's kit `label`, which `main` shows too in the same harness (0.0001–0.0013, 27 of 32 runs). With a 511 view arriving after hydration (late, cancelled, on-time and +12 rows, two alerts, on the 390 and 1440 viewports at the same eight moments): 16 runs, worst 0.0011. Nothing a row's status, delay or alert does moves anything.
- **LCP**, same harness plus slow 4G, five runs each: `main` 2324 ms median (the first open row's tap-on sentence, as #95 said), this branch **1404 ms**. The fare line for the default pair is in the loading placeholder, so the largest text is painted with the page and not after the options (#95's second lever); the first row also no longer opens by default (its first lever). This is not Lighthouse's own number: the preview's Lighthouse CI run is.
- **Why the first row no longer opens by default** (the brief allowed either): live alerts or "where it is now" arriving into an open first row would push the four rows under it inside the first screen after hydration. Five closed rows plus the fare line are 607–625 px (the line wraps on a phone), so the options' placeholder is 620 px (was 600, for five rows with the first open).
- A row's status and delay have their space before 511 answers: a 72 px × 20 px slot in the summary grid, and the bar's stub is drawn inside a fixed-height track.

## Stubbed or deferred

- **Alerts that name only the destination** reach a row only when they also name a train. The origin's stream carries alerts that touch the origin, a train leaving it, those trains' routes or the agency. It is the same gap as #113 on Now, and the same fix applies once the line-wide alerts topic is in the client (WP11): Plan reads it next to `useLive(pair.from)` in `PlanIsland.tsx` and passes it to `alertsFor`. Subscribing to the destination's station instead would also work, at one more stream per page.
- **A real expected arrival.** The origin's station view carries no arrival time, so arrival is the scheduled arrival plus the origin's delay (what the bar's stub already assumed), and "first to arrive" says "(with delays from 511)" when it counted one. A trip stream per row would give 511's own arrival; the brief rules it out.
- **A cancelled train has only been seen in a synthetic 511 view**: the recorded replay has none. `test/plan.test.ts` covers the rows' logic and the screenshots show it (`live-*`).
- **"Departed" shows only when 511 says so while the train is still due.** A train leaves the list when it leaves (a late one stays until its expected time), as before, rather than lingering greyed.
- **Hidden "Ride the N" on a cancelled train.** The brief says the action stays; for a cancelled train it would open a page about a train that isn't running.

## Deviations from the spec

- **First row not open by default.** Spec: the first option opened by default (code, not the old text). Why: above. `docs/screens.md` edited.
- **"Left Millbrae at 5:48 PM"** (brief). The time shows only when 511 gave one for that stop. 511 publishes no times for stops a train has already left, and the service marks those stops `departed` from the schedule when 511 says nothing (`services/live/internal/merge/merge.go`, `departureStatus`), so a time there would be a scheduled time passing as an actual one. "2 stops away" counts stops still ahead; nothing for a stale view, another run, a train not under way, a cancelled or finished one, or one past the rider's destination (`lib/where.ts`, tested).
- **The Cadence strip's label** says how many trains and how far apart ("4 trains, 5 to 23 min apart"), not which times, and leaves out a cancelled train. The heading row is untouched (WP9).
- **The foot says the live data isn't available, not that there is none**, when 511 gave nothing: "Live delays and alerts aren't available for these trains right now". The schedule alone can't say a train is on time (DelayTag's own rule).

## Known bugs and rough edges

- **A late train that 511 says is still at the platform joins the top of the list when 511 answers** (its scheduled time has passed, so the schedule alone had dropped it). That is the one case where live values add a row; it moves the list once. It needs a train that is late, not yet gone, and inside `LATE_SLACK` (30 minutes).
- **The Cadence label shifts 0.0001–0.0018 after hydration**, as on `main` (above).
- **`/plan?from=…` for a pair other than the default** logs a console warning that the preloaded default origin file wasn't used (#95's preload).
- Vitest runs the island code on Preact (the app's runtime); the new kit props are tested on React 19 in `packages/ui`.

## Noticed outside scope

- Every time on Plan could read a minute early after :30 seconds (12:55 shown as 12:54): `dep` counted from the exact moment, `start` from its minute. In `lib/trips.ts`, so fixed here with a test (`plan.test.ts` › "shows the schedule's own minute…"). `main` has had it since Plan read the real clock (WP4).
- The OfflineBanner (`layouts/Base.astro`) pushes the page down (0.033 CLS at 390) when the browser goes offline after the page has loaded; the offline runs below show it. That is the banner doing its job when the connection drops, so no issue was filed.

## How it was verified

`pnpm build && pnpm check` green (88 data tests, 138 kit tests, 142 web tests, 0 type errors, `honest.mjs` clean on 400 files, motion CSS ok, every page ≤ 70 KB), `pnpm ds:build` green.

Against `pnpm live:dev` (replay): Millbrae → San Francisco shows the 149 Local "+7" on its row with a stub on its bar and the foot labelled illustrative (`plan-detail/replay-late-390-light.jpg`); stopping the service turned the dot to "Stale · 33 s" at once with all five rows still there (`replay-stopped-390-light.jpg`); northbound Palo Alto → San Francisco showed "5 stops away" and "7 stops away" on open rows, with one trip stream per open row and none for closed ones. The recording has no cancellation: that state is the synthetic view below.

Playwright + `@axe-core/playwright` (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) on a production build at 390×844 and 1440×900, light and dark, Archivo loaded (`document.fonts`), a Thursday 5:57 PM clock: closed, row open (526 Express), another row open (156 Local), live, stale, offline: **24 runs, 0 axe violations**, CLS 0 in every one but offline (the banner above). The "live" states use a mock `services/live` serving 511-shaped (`source: "511"`) held-open streams built from the real schedule (a build only accepts 511), so a production build was exercised end to end: the 526 +4 with a train alert, the 154 cancelled, the 428 on time, the 156 +12, an alert for Palo Alto; "stale" is the service's own flag with a 3-minute-old view; "offline" is this device's last copy with the stream aborted. Two rows opened in turn show different content (the 526: First to arrive, 6 stops · skips 7, to San Jose Diridon; the 156: 13 stops, to Tamien).

The QA scripts are not in the repo (they drive a mock service on a port of the box); the result of each run is in the numbers above.

## Left over

- Nothing needs the owner. This PR closes #90 and #110. #113 (Now's destination-only alerts) shares its fix with the first item under "Stubbed or deferred". Check the preview's Lighthouse run: `/plan/` LCP should be well under 2.0 s now.
