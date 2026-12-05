# Handoff: `plan-second-pass` thread (#141, #142, #143, #145, #146, #147, #148, #149, #150)

These are nine Plan bugs from the code review of #117 (Nov 21). Each one was confirmed on `main` @ `cc88e29` first. None had gone away: #209 moved the countdowns to the service's clock and touched none of these paths. Each fix is its own commit, with a test that fails on `main`. Screenshots are in [`plan-second-pass/`](plan-second-pass/).

## How each was confirmed on `main`

The e2e tests ran against an e2e build of `main` (`PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test`), and the unit tests ran against `main`'s `lib/`. Every one failed:

| issue | test | on `main` |
| --- | --- | --- |
| #141 | `test/plan.test.ts` › "counts only what 511 says…" | "7 stops away" from a trip with no 511 departure |
| #142 | `e2e/plan-second-pass.spec.ts` › "a slow schedule file…" | trains 425, 153, 527, 155, 429 (northbound) under "Trains to Palo Alto" |
| #143 | `test/plan.test.ts` › "keeps a train that is more than 30 minutes late…" | the 6:20 PM 526, 40 min late, missing at 6:51 PM (first row: the 156) |
| #145 | e2e › "the foot counts the open row's 511 trip view…" | "Live delays and alerts aren't available" under "1 stop away" |
| #146 | `test/plan.test.ts` › "…whenever a delay from 511 decided the line" | "First to arrive" with no qualifier |
| #147 | e2e › "the late stub on the last train…" | a 16-minute stub for a 35-minute delay |
| #148 | e2e › "a pair that isn't the default" (both tests) | "tap on at San Francisco…" in the HTML; CLS 0.0408 |
| #149 | e2e › "a pair change closes the open row's trip stream" | `/sse/trip/526` still open with every row closed |
| #150 | e2e › "when the focused row leaves the list…" | focus on `<body>` |

## Shipped

- **#141** `lib/where.ts`: `whereNow` counts only stops 511 reported the train left (`provenance` isn't `"schedule"`), or 511's own position. Between two stops, the train has left the first one. At a station, it has left the one before. A stop's time shows only when it is 511's. `plan.test.ts` had pinned the old behaviour: its helper built departed stops as `"schedule"` and expected "N stops away". The helper now marks them as 511's, and a new test covers the timetable-only case and the position cases.
- **#142** `PlanIsland.tsx` `show()`: each request gets a number, and only the latest one's answer (or failure) is shown.
- **#143** `lib/trips.ts` `planFor` now uses the station board's `LATE_SLACK` (60 min, `lib/board.ts`), and `lib/plan.ts` no longer has its own. **The board's look-back was chosen**, as the brief suggested. The other option, one keyed to the largest delay in the live view, buys nothing: 511's station view only reaches 45 minutes back (`StationView.departures`), so the hour already covers every late train the view can carry. The Now desk and the Station board use the same constant. `trips.ts` is a lazy chunk, so the first script doesn't change.
- **#145** `PlanIsland.tsx`: the island reads the open row's trip view (`useLive(openTrain)`, the same stream the row follows) and works out where the train is, as the row does. When the row says where its train is, the foot counts that as live: "Times are the published timetable, except where the 424 is now, which is from 511." (Or "…; that, delays and alerts are from 511." when the station stream has values too.) LiveDot and the time then follow that feed when the station's stream has nothing.
- **#146** `lib/compare.ts`: a `Contender` carries `delay` (minutes) instead of `late`, so `compare` can also work the line out from the timetable alone. The qualifier shows when this train or the one it names is late, or when which train is first changes without the delays. `plan.test.ts` expected the plain "First to arrive" for exactly the issue's case, and now expects the qualifier. A new test covers a delay that changes nothing.
- **#147** `PlanIsland.tsx`: the axis end counts each row's delay as the bars do (511's or the scenario's; none for a cancelled train).
- **#148** `PlanIsland.tsx`: the loading placeholder names no fare and no station. Its first line is as long as the fare line: "One Clipper fare for every train · tap on where you board, tap off where you get off". It keeps #95's lever: it is still the page's largest text, painted with the page. The status line is "Loading trains…". The Cadence heading says "Trains in the next hour" until hydration.
- **#149** `PlanIsland.tsx`: the open train is cleared on every pair change.
- **#150** `PlanIsland.tsx` + `lib/plan.ts` `goneWhy`: the island remembers which row has focus (from `focusin`, because a removed element sends no event). When that row leaves while focus is on `<body>`:
  - focus moves to the next row still listed, or to the list's heading (`tabIndex={-1}`) when none is left;
  - one sr-only status line, in the page from the start, says why: "511 says the 526 has left San Francisco, so it's no longer listed." or "The 526's departure time has passed, so it's no longer listed."
  
  The open train is cleared when its row leaves, so its trip stream closes then too, as for #149.
- **Tests:** `apps/web/test/plan.test.ts` grew from 28 to 32 tests. The new `apps/web/e2e/plan-second-pass.spec.ts` has 7 tests. Live rows in the e2e tests come from views built in the test: `routeLive` with no views (503) for "no live service", and otherwise a held-open SSE server on a free port. `routeLive`'s one-shot stream ends, the client marks it stale, and a stale trip view says nothing about where the train is. Axe runs in both themes over the three live states. `PLAN_SHOTS=<dir>` saves the screenshots.
- **Specs:** `docs/screens.md` › Plan.

## Measurements (headless Playwright, production e2e build)

- **CLS, #148:** 390×844, CPU 6×, clock Tue Dec 1 2026 5:57 PM. `/plan/?from=millbrae&to=san-jose-diridon` measured **0.0408 on `main`, 0.0080 now**. `/plan/` measured 0.0076 on both. What is left on both pairs is the station bar growing 11 px when its pickers hydrate (#226; another package's). The Millbrae page's extra 0.0004 is the Cadence heading wrapping to a second line for "San Jose Diridon". While bisecting this I found that a status line gaining words at hydration counts as a shift in Chromium: "Loading trains…" becoming "Loading trains from San Francisco…" took the default pair from 0.0076 to 0.08. So the line names no station.
- **LCP, default pair:** 4× CPU, slow 4G (150 ms, 1.6 Mbps), 390×844, five runs. `main` had a median of 988 ms, this branch 970 ms. Both times the LCP element is the placeholder's first line, painted with the page. This is not Lighthouse's number; the preview's Lighthouse run is.
- **Script, `/plan/`** (`pnpm --filter @caltrip/web size`, gzip): **29.9 KB on `main`, 30.8 KB now** (+0.9). The growth is `lib/where.ts`, which moved from the open row's chunk into the first script for #145, plus #150's focus handling.

## Stubbed or deferred

- The station bar still shows the default pair before hydration (San Francisco → Palo Alto on `/plan/?from=millbrae…`). That is the bar's own HTML; it was left alone as briefed, since another package is about to change it.

## Deviations from the spec

- None beyond what `docs/screens.md` now says: the loading placeholder's wording and the generic Cadence heading before hydration (#148), and the foot's wording when the open row says where its train is (#145).

## Known bugs and rough edges

- **#226**: the station bar grows 11 px at hydration on every pair (CLS 0.0076 at 6× CPU).
- The status line from #150 stays in the DOM, visually hidden, until the next row leaves. Screen readers announce it once when it changes. A virtual cursor that lands on it later reads it again.

## Noticed outside scope

- **#226** (above).
- `src/pages/timetable.astro` imports `formatTime` and never uses it (an `astro check` hint).

## How it was verified

- `pnpm build && pnpm check` is green: 120 data, 244 kit and 408 web tests, 0 type errors, `honest.mjs`, `once.mjs`, motion CSS, and every page ≤ 70 KB.
- `pnpm qa:browser --routes /plan/ --at 2026-12-10T17:57:00-08:00`: 4 runs at 390 and 1440, light and dark, all clean, with Archivo loaded. The screenshots are `plan-*.png`.
- `pnpm e2e` on the e2e build: **135 passed**, the 7 new ones included. `where-from-511-*`, `late-stub-*` and `focus-moved-*` come from that run (`PLAN_SHOTS`), with no axe violations in either theme.
- I looked at the page in the shared Browser while working (Millbrae → San Jose Diridon), then closed the tab, unregistered the site's service worker and cache, and set the page size back to `fit`. No measurement comes from it.

## Left over

- Nothing needs the owner. #226 is for the station bar's package.
