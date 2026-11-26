# Handoff — `qa-pass` thread (#127)

A QA pass over everything merged from 2026-11-17 to 2026-11-19 (`94d1b37..272b067`: #109, #112, #116, #117, #121, #123, #124, #126). It finds and files defects. **Nothing is fixed here**: no app, kit or service code changed. 38 issues were filed, **#130 to #167**, one per defect.

## Shipped

- This file, and screenshots under `docs/handoff/qa-pass/`:
  - `routes/`: the first screen of every route × size × theme on the built site, plus each route without script (`<route>-<size>-<theme|nojs>.jpg`; the 1440 shots are scaled to half size).
  - The other files are the evidence the issues link to.
- Issues #130–#167 (list below). Each has the page, size and theme, a repro, a screenshot path or "found in code", and the file and line.

### How it was checked

The tooling lived in a scratch folder outside the repo (Playwright 1.65.1, `@axe-core/playwright` 4.14 and axe-core 4.14.1). It isn't committed.

- **Built site:** `pnpm build`, then `astro preview` on :4400. No `PUBLIC_LIVE_URL`, so this is schedule only.
- **Dev:** `pnpm dev` (:4321) against `pnpm live:dev` (:8787, the `testdata/evening` replay).
- **The sweep, per route × size × theme:** a full-page screenshot; axe with the WCAG 2.0/2.1/2.2 A and AA tags; `document.fonts.check('16px "Archivo Variable"')`; and a keyboard pass. The keyboard pass tabbed until focus wrapped and flagged any stop that was zero-size, off-screen, without a focus style, without a name, or obscured at its centre.
- **No script:** each route once per size, with JavaScript off. axe can't run without script, so the no-script column is a reading of the page and its screenshot.
- **Live states:** run on the dev server. A position "placed from stop times" (#124) and a destination-only alert (#123) aren't in the replay, so they were injected in the browser. Playwright served the service's own snapshot with `estimated: "stop-times"` set on one train, or two synthetic alerts added (labelled "QA synthetic" in their titles), plus the service's heartbeat clock. Nothing was changed in the service or its testdata.
- **Production:** https://caltrip.pages.dev with JavaScript on and off, and `/healthz` on https://caltrip-live.fly.dev.
- **Code review:** three reviewers, one for Plan (#117 and the `PlanIsland.tsx` merge), one for the live service and live UI (#116, #123, #124, #126), and one for search, glance and brand (#109, #112, #121). I re-read or reproduced each finding before filing it. Two review findings were dropped: the map sheet handle's 20px button (its `::before` makes the hit area 44px), and an unlabelled search input (it has a `<label>`).

## Results: every route × size × theme

The sweep ran on the built site, and the dev-server sweep repeated it. axe: **0 violations in all 52 runs on the built site and all 52 on dev.** The one dev hit (¹) is `target-size` on two tabs that Astro's dev toolbar half-covers, which is dev only. Archivo loaded in every run. "Keyboard" counts the tab stops before focus wraps. No-script was read once per size, in light.
| Route | Size | Theme | axe built / dev | Archivo | Keyboard (tab stops) | No script | Issues |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 390 | light | 0 / 0 | yes | pass (16) | pass: whole day | #135 |
| `/` | 390 | dark | 0 / 0 | yes | pass (16) | (as light) | #135 |
| `/` | 1440 | light | 0 / 0 | yes | pass (54); InfoTip Enter #139 | pass: whole day | #138 #139 #135 #162 #167 |
| `/` | 1440 | dark | 0 / 0 | yes | pass (54); InfoTip Enter #139 | (as light) | #138 #139 #135 #162 #167 |
| `/plan` | 390 | light | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | whole day; #133 #134 | #130 #133 #134 |
| `/plan` | 390 | dark | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | (as light) | #130 #133 #134 |
| `/plan` | 1440 | light | 0 / 0 | yes | pass (21); InfoTip Enter #139 | whole day; #133 #134 | #138 #139 #133 #134 |
| `/plan` | 1440 | dark | 0 / 0 | yes | pass (21); InfoTip Enter #139 | (as light) | #138 #139 #133 #134 |
| `/plan?from=palo-alto` | 390 | light | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | whole day (default pair); #133 #134 | #130 #133 #134 |
| `/plan?from=palo-alto` | 390 | dark | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | (as light) | #130 #133 #134 |
| `/plan?from=palo-alto` | 1440 | light | 0 / 0 | yes | pass (21); InfoTip Enter #139 | whole day (default pair); #133 #134 | #138 #139 #133 #134 |
| `/plan?from=palo-alto` | 1440 | dark | 0 / 0 | yes | pass (21); InfoTip Enter #139 | (as light) | #138 #139 #133 #134 |
| `/timetable` | 390 | light | 0 / 0 ¹ | yes | pass (25) | pass: whole timetables | — |
| `/timetable` | 390 | dark | 0 / 0 | yes | pass (25) | (as light) | — |
| `/timetable` | 1440 | light | 0 / 0 | yes | pass (25) | pass: whole timetables | — |
| `/timetable` | 1440 | dark | 0 / 0 | yes | pass (25) | (as light) | — |
| `/stations` | 390 | light | 0 / 0 | yes | focus under tab bar (6 of 43) #130 | pass: all 31 | #130 |
| `/stations` | 390 | dark | 0 / 0 | yes | focus under tab bar (6 of 43) #130 | (as light) | #130 |
| `/stations` | 1440 | light | 0 / 0 | yes | pass (43) | pass: all 31 | — |
| `/stations` | 1440 | dark | 0 / 0 | yes | pass (43) | (as light) | — |
| `/stations?q=stanford` | 390 | light | 0 / 0 | yes | focus under tab bar (2 of 29) #130 | pass: all 31 (search needs script) | #130 #137 |
| `/stations?q=stanford` | 390 | dark | 0 / 0 | yes | focus under tab bar (2 of 29) #130 | (as light) | #130 #137 |
| `/stations?q=stanford` | 1440 | light | 0 / 0 | yes | pass (29) | pass: all 31 (search needs script) | #137 |
| `/stations?q=stanford` | 1440 | dark | 0 / 0 | yes | pass (29) | (as light) | #137 |
| `/stations/palo-alto` | 390 | light | 0 / 0 | yes | focus under tab bar (1 of 22) #130 | pass: whole day | #130 |
| `/stations/palo-alto` | 390 | dark | 0 / 0 | yes | focus under tab bar (1 of 22) #130 | (as light) | #130 |
| `/stations/palo-alto` | 1440 | light | 0 / 0 | yes | pass (22) | pass: whole day | — |
| `/stations/palo-alto` | 1440 | dark | 0 / 0 | yes | pass (22) | (as light) | — |
| `/stations/san-jose-diridon` | 390 | light | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | pass: whole day | #130 |
| `/stations/san-jose-diridon` | 390 | dark | 0 / 0 | yes | focus under tab bar (1 of 21) #130 | (as light) | #130 |
| `/stations/san-jose-diridon` | 1440 | light | 0 / 0 | yes | pass (21) | pass: whole day | — |
| `/stations/san-jose-diridon` | 1440 | dark | 0 / 0 | yes | pass (21) | (as light) | — |
| `/ride/526` | 390 | light | 0 / 0 | yes | pass (12) | pass: stops, no countdown | — |
| `/ride/526` | 390 | dark | 0 / 0 | yes | pass (12) | (as light) | — |
| `/ride/526` | 1440 | light | 0 / 0 | yes | pass (12) | pass: stops, no countdown | — |
| `/ride/526` | 1440 | dark | 0 / 0 | yes | pass (12) | (as light) | — |
| `/alerts` | 390 | light | 0 / 0 | yes | pass (11) | pass here; blank in production #131 | #131 |
| `/alerts` | 390 | dark | 0 / 0 | yes | pass (11) | (as light) | #131 |
| `/alerts` | 1440 | light | 0 / 0 | yes | pass (11) | pass here; blank in production #131 | #131 |
| `/alerts` | 1440 | dark | 0 / 0 | yes | pass (11) | (as light) | #131 |
| `/map` | 390 | light | 0 / 0 | yes | pass (39) | #132 | #132 |
| `/map` | 390 | dark | 0 / 0 | yes | pass (39) | (as light) | #132 |
| `/map` | 1440 | light | 0 / 0 | yes | pass (38) | #132 | #132 |
| `/map` | 1440 | dark | 0 / 0 | yes | pass (38) | (as light) | #132 |
| `/map/san-jose-diridon` | 390 | light | 0 / 0 | yes | pass (16) | pass: station sheet | — |
| `/map/san-jose-diridon` | 390 | dark | 0 / 0 | yes | pass (16) | (as light) | — |
| `/map/san-jose-diridon` | 1440 | light | 0 / 0 | yes | pass (14) | pass: station sheet | — |
| `/map/san-jose-diridon` | 1440 | dark | 0 / 0 | yes | pass (14) | (as light) | — |
| `/map/san-jose-diridon/platforms` | 390 | light | 0 / 0 | yes | pass (9) | #132 | #132 |
| `/map/san-jose-diridon/platforms` | 390 | dark | 0 / 0 | yes | pass (9) | (as light) | #132 |
| `/map/san-jose-diridon/platforms` | 1440 | light | 0 / 0 | yes | pass (7) | #132 | #132 |
| `/map/san-jose-diridon/platforms` | 1440 | dark | 0 / 0 | yes | pass (7) | (as light) | #132 |

¹ Astro's dev toolbar overlaps the Timetable and Stations tabs at 390 on the dev server. That doesn't happen in a build.

## Live states (dev server + `pnpm live:dev`)

| State | Seen | Result |
| --- | --- | --- |
| Fresh | Now, Station, Plan, Alerts, Map, Ride: "Live · N s ago", `[ILLUSTRATIVE]` and "a replayed 511 recording" | pass |
| Stale (service stopped 45 s) | Every page turns "Stale · 57 s"; Ride says "no live data for this train right now" | Now's strip keeps its OK mark: **#157** (`stale-now-1440-dark.jpg`) |
| Offline (dev) | OfflineBanner "Offline · live times as of 5:56 PM"; dev has no service worker, so islands wait | not representative; checked on the build below |
| Offline (build, service worker) | `/plan`, `/timetable`, `/stations/palo-alto`, `/ride/526`, `/alerts` and `/map` from the cache; an unkept station falls back to `/timetable/` | Now once said "Can't load the timetable": **#140** (`offline-now-build-390-light.jpg`) |
| Placed from stop times (#124) | Map list: "Southbound Local 148, approaching Sunnyvale, estimated from 511's stop times", and the note "1 is estimated from the recording's stop times…"; Now's LineStrip hidden list: "Local 150 southbound, between Hillsdale and Belmont, estimated from the recording's stop times." (1440); **Ride's "estimated" line renders**: "the position is estimated from the recording's expected stop times, which its reported position contradicted" (`estimated-ride-150-390-dark.jpg`, both themes, both sizes) | pass; ends of the line: **#156** |
| Destination-only alert (#123) | Now's strip: "Your route: 1 alert from 511"; Alerts: "Your route · Major disruption" (`injected-destination-alert-*.jpg`) | pass |
| Header alert count | "Alerts, 1 on your trip" on every page once `/now/alerts` has the alert | pass |
| Plan rows with delays | Millbrae → San Francisco: 149 "+8 minutes late", open row "4 stops away" (`replay-plan-delay-open-row-390-light.jpg`) | pass; but see **#141** (the count can come from the timetable alone) |
| Strip grows when "Across the line" arrives | 46px → two lines; the line under it moves 38px at both sizes | **#135** (`now-strip-before/after-390-light.jpg`) |

## Production spot check (2026-11-21 03:20–03:30 UTC, Friday 7:20 PM in California)

- **`/healthz`:** `"source": "511"`, all three feeds fresh, **5 keys, none retired**, 30–31 requests used per key this hour (152/hr). `rateLimitRemaining: 59` is one key's header; see #159.
- **Live.** Now, Plan, Station (Palo Alto, San Jose Diridon), Alerts, Map and Ride (155) all read "Live · N s ago / Live from 511". Palo Alto showed 157 "+2 minutes late", and Diridon showed 159 "Boarding". axe was 0 on all of them at 390 light and 1440 dark, and Archivo loaded.
- **Map.** "All 11 positions are from 511": 511 had no contradicting position, so production had no estimated train to show.
- **Alerts.** One current elevator alert (San Mateo, "Across the line") and one planned one (Diridon, Nov 23–24). Nothing was on the saved trip, so the header showed no count. That is correct.
- **No script.** `/alerts/` is blank (**#131**); `/` is fine.
- **Unknown paths** return the home page with 200 (no 404 page): **#164**.

## Known items from the brief

1. **Now strip grows when an "Across the line" line arrives.** Real, and larger than the brief said: 38px, not 20px. Filed as **#135**.
2. **`/` LCP over 2 s once (run 44596742679).** Real. The median was 2016 ms (runs 2491, 2016, 1969) on a copy-only commit, against 947–1645 ms on the run before. `/` has no margin. Filed as **#136**.
3. **`stops.json` missing.** Real on `main`. Production answers `/places/stops.json` with the home page's HTML. The `stops` workflow ran for the first time on 2026-11-21 and opened **#129**. Filed as **#137**, which closes when #129 merges; the offline consequence is **#164**.

## Code review: the `PlanIsland.tsx` conflict resolution

The two hand merges (2bf8e31, 9a9138b) are **sound**. Compared with both parents of each merge, nothing was lost, and the three pieces work together:
- the InfoTip and CadenceKey in the Cadence heading (`PlanIsland.tsx:160-166`);
- the lone `?from=`/`?to=` rule (`:71-81`, `lib/places.ts` `planPair`);
- the live rows (overlay, status slot, LiveDot and the Provenance foot).

The Plan defects below are in #117's own code or older code it builds on.

## Known bugs and rough edges (filed)

**From the browser**
- #130 Phones: keyboard focus can sit entirely under the bottom tab bar (WCAG 2.2 2.4.11)
- #131 Alerts blank without script when the build has a live service (production)
- #132 Map without script says "Loading the timetable…" forever (predates the range)
- #133 Plan without script: From select 63px, "S…"
- #134 Plan without script: empty Cadence card
- #135 Now strip grows 38px when the alerts arrive
- #136 `/` LCP has no margin on the 2 s budget
- #137 BART and VTA stations never appear: `stops.json` isn't on main (#129 adds it)
- #138 InfoTip opened by hover ignores Escape (WCAG 1.4.13)
- #139 InfoTip: the first Enter after Tab opens it does nothing
- #140 Offline: Now once couldn't load the timetable Plan had just used (1 in ~10)

**Plan (#117)**
- #141 "N stops away" from the timetable alone
- #142 A slow schedule file overwrites a newer pair
- #143 A train over 30 min late drops out
- #144 "-1:-5 AM" after midnight
- #145 The foot line contradicts the open row
- #146 "First to arrive" loses "(with delays from 511)"
- #147 The late stub on the last train is clipped
- #148 The default pair's fare shows on other pairs before hydration
- #149 A trip stream stays open after a pair change
- #150 Focus is lost when the open row leaves
- #151 The open row's figures fade in
- #152 "Ride the N" is 40px

**Live service and live UI (#116, #123, #124, #126)**
- #153 1 or 2 keys: polling at 100% of the budget
- #154 Key retirement: permanent, no re-fit, `/healthz` stays 200 (owner decision)
- #155 An old trip-updates copy overrides a fresh fix
- #156 An estimate at the ends of the line reads "leaving" or "departed"
- #157 Now's strip shows "no alerts" with the OK mark from a stale or cached copy
- #158 Station and Ride alerts can be hours old under "From 511"
- #159 `rateLimitRemaining` is the last key's
- #160 `PER_KEY_PER_HOUR=0` disables both limits
- #161 The docs give the old intervals; "about every minute" assumes 3+ keys

**Search, glance and brand (#109, #112, #121)**
- #162 LineStrip's hover name sits away from its station
- #163 `once.mjs` misses inlined styles
- #164 Offline place search fails when `stops.json` is missing; no 404 page
- #165 LineStrip alert labels can drop to colour alone (latent)
- #166 "san josé" finds no station
- #167 Now desk repeats the hero's train (owner call)

## Checked and fine

- **Data honesty.** A production `dist/` holds no fixture alert, delay, track or moment (`honest.mjs`). Replays are rejected outside dev, and the live service refuses to replay in production (`REQUIRE_511_KEY`). Every live value seen had a LiveDot and a Provenance line.
- **Kit React 18/19 compatibility.** InfoTip, LineStrip, StopsDisclosure, AlertCard and SavedTrip use no `use()`, `useActionState`, `useOptimistic`, ref-as-prop or `<form action>`.
- **Motion.** The new animations (LineStrip glide, InfoTip Roll, map chrome) have reduced-motion twins. The one figure fade is #151.
- **Colour plus a word.** Late and cancelled rows, AlertCards, LiveDot and the estimated train (hollow mark plus "Estimated") all carry a word. The latent exception is #165.
- **No agency logo or wordmark** in the header mark, favicon, touch icon, manifest or social image.
- **Keys and secrets.** Round-robin is a plain incrementing index with identical headers on every key. Duplicate keys are dropped. Keys appear in no log, `/healthz` output or Sentry event. `go vet` and `go test -race` are clean.
- **Dark theme.** No contrast failure in any of the 26 dark runs.

## Noticed, not filed

- `/map/` ends up in the service worker's cache, though `sw.js.ts` and `docs/screens.md` › Offline say map pages aren't kept. The page posts what it loaded to the worker, and the `caltrip-keep` handler has no `/map` filter. Offline it shows a usable map page ("The background map couldn't load here…"), so this looks harmless. The spec or the filter should change; that is the owner's choice.
- Ride lists 511's "Northbound elevator out of service at San Mateo" on southbound trains (148, 150) that call at San Mateo. This matches the spec's "alerts naming the train or either station", so it isn't a defect, but it is noisy.
- The `ci / live` flake #94 (`TestRunPollsEachFeedOnItsInterval`) is still open. #126 didn't touch it.

## Not covered

- **Production estimated positions, delays on Plan, and the header count** were not seen live: 511 had no contradicting position and nothing on the saved trip, and the evening trains were on time. They were checked against the replay with injected values (above).
- **Offline with a build that has `PUBLIC_LIVE_URL`** (the device's last live copy) wasn't repeated. A local build can only accept `source: "511"`, and running a second poller on the owner's keys would spend their quota.
- **Lighthouse** wasn't re-run. #136 is from CI's artifacts.

## Deviations from the brief

- Ride's "estimated" label was checked on `/ride/150/` rather than `/ride/526/`. In the replay at 5:57 PM the 526 hasn't left, so it has no position to estimate. `/ride/526/` is in the matrix.
- Screenshots: first-screen JPEGs of the matrix are committed. The full-page originals (about 35 MB) stayed in the scratch folder.
