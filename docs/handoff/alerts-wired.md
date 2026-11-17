# Handoff — `alerts-wired` thread (#91, with #94 and #103)

Alerts reach the app now: the live service has a line-wide alerts topic, the Alerts page follows it, the Alerts tab counts what's on the rider's trip, and Station, its map sheet and Ride show 511's alerts where riders look. Screenshots (390×844 and 1440×900, light and dark, against `pnpm live:dev`'s evening replay unless noted): [`alerts-wired/`](alerts-wired/).

## Shipped
- **Service: the alerts topic** (`services/live`). `GET /sse/alerts` and `GET /now/alerts`: every current and planned alert on the line, unfiltered, by id (`merge.AlertsView`, `State.Line`, `merge.DiffAlerts`, `server.AlertsTopic`). The header follows the service-alerts feed (stale 90 s past its 10-min poll, or rejected, or not arrived); same snapshot / patch / freshness protocol. Built from the copy the poller already holds: one fetch per feed per poll, as before (`TestAlertsTopic`); `/healthz` unchanged. Alerts naming an elevator as their stop carry `affects.elevators: [{id, stationId, name}]` (`schedule.Elevator`). Tests: `internal/merge/alerts_test.go` (unfiltered, own staleness, the evening recording's elevator, patches reproduce snapshots), `TestPatchesReproduceSnapshots` covers the topic across both recordings, `internal/server` `TestAlertsTopic`. `scripts/sse-smoke.sh` takes the stream path as a third argument: `scripts/sse-smoke.sh http://localhost:8787 75 /sse/alerts` passed locally (snapshot at once, heartbeats every 15 s, open 72 s).
- **#94** (`internal/server/poller.go`, `intervals_test.go`). `Options.NewTicker` (default `time.NewTicker`); `TestRunPollsEachFeedOnItsInterval` fires each feed's ticker by hand on a virtual clock and waits for the polls, so it counts exactly (50, 10, 5 in a virtual second) instead of timing a runner. 8 of 8 under `-race -count=8`.
- **Client** (`packages/data/src/live`). `resolveTopic("alerts")`, `AlertsView`, `subscribe("alerts")`, normalising and patching by id, `AlertElevator`; the fixture fallback gives the scenario's alerts for the topic. Tests in `test/live.test.ts`.
- **Alerts page** (`apps/web/src/islands/AlertsIsland.tsx` + `.module.css`, `pages/alerts.astro`). On your trips / Across the line / Planned, the "where" line on each card, the empty state, stale, the device's last copy, can't-reach and not-connected copy. `docs/screens.md` › Alerts has the rules.
- **`apps/web/src/lib/alerts.ts`**: `onTrip`, `groupAlerts`, `whereLabel`, `stationNotices`, `trainsAhead`, the pair-trains cache. Tests in `lib/alerts.test.ts`, including agreement with `routeStatus`.
- **Header count** (`components/SiteHeader.astro`): an inline script, 820 B gzip, fetches `/now/alerts` once after load and writes the count and "Alerts, N on your trip". The badge is a copy of the kit's own from a `<template>`. `lib/hero.ts` `loadHero` and `loadPairTrains` remember the pair's next-three-hours trains for it (`localStorage` `caltrip.pairTrains`).
- **Station** (`islands/StationBoardIsland.tsx`): notices between the direction tabs and the board; the board waits for the stream (at most 1.5 s) so they land together. Inline styles: one more rule in the module took the page past Astro's 4 KB inline CSS (`motion-css.mjs` failed).
- **Map Station sheet** (`map/sheets.tsx`): the same notices from the station's stream, under the departures; the Provenance line no longer calls them fixture values outside the scenario. `LiveMap.tsx` untouched.
- **Ride** (`islands/RideIsland.tsx` + `.module.css`): the trip stream's current alerts as compact AlertCards, and a "1 alert" link in the train's line.
- **Now's strip** (`lib/hero.ts` `routeStatus`): matches with `onTrip` over the card's trains and the remembered pair trains.
- **Guards** (`scripts/honest.mjs`): also fails a production page whose Alerts tab has a count in its HTML (checked: `honest.mjs --all` on a scenario build reports the count on its pages).
- **#103**: `docs/screens.md` › Live no longer says SavedTrip can't pass `stale`; `docs/facts.md`'s 59-min and heritage rows say the kit was fixed in WP12, dated 2026-11-17.

**Measured** (dev server + `pnpm live:dev` evening replay, Playwright, 4× CPU slowdown; `main` the same way):

| page | CLS 390 / 1440, `main` | CLS 390 / 1440, this branch |
| --- | --- | --- |
| `/alerts/` | 0 / 0 | 0 / 0 |
| `/stations/san-mateo/` (notice) | 0 / 0.003 | 0 / 0.007 (see Known bugs) |
| `/ride/151/` (alert) | 0.003 / 0.001 | 0.003 / 0.002 |
| `/map/san-mateo/platforms/` (notice) | 0.004 / 0.015 | 0.004 / 0.017 |
| `/` | 0.015 / 0.082 | 0.015 / 0.082 (#114, not this PR) |

Built without a reachable service (what Lighthouse CI sees), every touched page measures the same as `main`.

## Stubbed or deferred
- **`PUBLIC_LIVE_URL` is not set** (owner step on #91), so production and previews still build without the live layer and `/alerts/` shows the not-connected copy. Everything here was verified against `pnpm live:dev`.
- **WP9's LineStrip `alerts` prop** (#89): #89 hadn't merged when this PR opened, so it merges second and passes the line-wide alerts (`useLive<AlertsView>("alerts")`, `lib/alerts.ts`) to its LineStrip.

## Deviations from the spec
- **Ride's alerts under the header** (#91 milestone 5). The cards sit after the stops on phones and under the panel from 960px, with a "1 alert" link in the train's line (44px to tap, 20px in the layout). Under the header they pushed the next stop and the stops down when they arrived: CLS 0.16 at 390×844 with the replay's alert. `docs/screens.md` › Alerts says so.
- **Map sheet notices** sit under the departures, not over them: they arrive after the timetable, and over the board they shifted the sheet (0.062 at 1440 with a hold like Station's).
- **"Compact" AlertCards** are the kit's AlertCard with the body's first sentence. The kit has no compact variant, and `packages/ui` is outside this package's paths.
- **The card's "where"** goes in AlertCard's `when` line ("Elevator at San Mateo, northbound · Through Oct 31, 2026"), for the same reason.
- **Route-only alerts** ("Express trains") are Across the line, not On your trips: the matching takes train numbers, not services.

## Known bugs and rough edges
- **Station page at 1440 with a notice: CLS 0.007** (`main` 0.003). The board spans three grid rows beside "At the station", Connections and the map link (`pages/stations/[id].astro`), so a taller board moves those down. The mechanism is on `main` (the board replacing its placeholder); a notice adds its 44px. Fix: give `.station` a last `1fr` row and the board `grid-row: span 4` at 960px, minding the page's 4 KB inline CSS.
- **Now's strip misses alerts naming only the destination station**: it reads the origin's station stream (#113).
- **The header count's trains** are whatever this device last worked out for the pair, within three hours (Now or Alerts). A train-specific alert on a page loaded with no such list counts only if it also names a station of the pair or the whole line.
- **Severity words** follow 511's severity: the evening recording's elevator alert is a WARNING, so its card says "Minor delay".

## Noticed outside scope
- #113: Now's strip and destination-only alerts (SavedTripIsland).
- #114: Now desk shifts 0.082 at 1440×900 (on `main` too).
- #115: `packages/data/README.md` doesn't list the alerts topic.
- #83 (open already): the site header paints over the map at 390 and 1440; it shows in the map screenshots here.
