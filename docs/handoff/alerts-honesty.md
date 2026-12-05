# Handoff — `alerts-honesty` thread (#158, #157, #135, #131)

511's alerts now say how old they are wherever riders see them, Now's status strip arrives without moving anything, and the Alerts page says something without script. One commit per issue, plus the kit change in its own commit. Screenshots (headless Playwright against the e2e build, test data in the service's shapes; 390 and 1440, light and dark): [`alerts-honesty/`](alerts-honesty/).

## Shipped
- **#158, service** (`services/live/internal/merge`). Station and trip views carry `AlertsFreshness`: `alertsAsOf` (the service-alerts copy's publish time, `null` before it arrives) and `alertsStale` (that feed's staleness, as the alerts view's header judges it), because their header follows trip updates while their alerts come from the last good service-alerts copy. Patches always carry both; `finishView` sends a freshness event (`ViewFreshness`: the header and both fields) when only they changed. Test: `TestViewAlertsCarryTheirOwnFreshness` (alerts_test.go): current, two hours old with trip updates current, rejected, not arrived, the alerts going stale as a freshness event, patches reproduce the snapshot. The test helpers `applyStation` and `applyTrip` take the new fields, so `TestPatchesReproduceSnapshots` covers them across both recordings. `pnpm live:test` green (replay only, no key).
- **#158, client** (`packages/data/src/live/views.ts`). `AlertsFreshness` on `StationView` and `TripView`; `normalizeView`, `applyPatch` and `applyFreshness` keep the fields, and leave them absent when the service doesn't send them. Tests in `test/live.test.ts`.
- **#158, web** (`apps/web/src/lib/alerts.ts` `alertsFrom`, `staleWords`). Station notices (`StationBoardIsland.tsx`) and Ride's alert cards (`RideIsland.tsx`) end with "From 511", or for an old copy the hero's words for stale times: "From 511 · Stale · 125 min", "This device's last copy from 511 · Stale · 12 min", "From a replayed 511 recording · Stale · 10 min". Stale = the service says so, the connection is lost, or it is the device's copy.
- **Kit** (`packages/ui/src/components/StatusStrip`). `status: "unknown"`, a hollow `ink-3` square; the headline and `elsewhere` are one line each with an ellipsis, so the strip is 46px with one line and 66px with two, whatever the words. README and preview updated; `pnpm ds:build` green.
- **#157** (`lib/hero.ts` `routeStatus`, `SavedTripIsland.tsx`). With a stale line-wide alerts view (the service says the feed is late, the connection is lost, or the device's copy), the strip's second line starts "Stale · 12 min" or "Stale · 125 min · this device's last copy", and the OK mark becomes `unknown`. Alerts it does hold keep their colour. The words are built in `routeStatus` (the lazy hero chunk), so Now's first script is unchanged.
- **#135** (`routeStatus`, `SavedTripIsland.module.css`). The held box ("Checking 511 for alerts…", "Can't reach 511's alerts right now.") is 66px, the two-line strip's height, and the strip always has its second line ("Across the line: nothing right now" when there is nothing else, the Alerts page's words for an empty group).
- **#131** (`pages/alerts.astro`). With a live service in the build, a `ct-nojs-only` block: "Without script Caltrip can't show 511's live alerts. Caltrain posts current alerts on caltrain.com." and a Provenance line.
- **e2e** (`apps/web/e2e/alerts-honesty.spec.ts`, 13 tests). Its own live-service harness: a local server that `live.test` requests are sent on to, so streams stay open as the service's do (a stream that ends after its snapshot is a lost connection, and the client rightly calls everything stale). Heartbeats carry no clock, so `page.clock`'s evening holds.

**Measured** (#135; headless Playwright, `layout-shift` PerformanceObserver, the e2e build; the hero's 6:20 five minutes late so the tip sits under the strip, both in view; the alerts answering 3 s after the rest):

| | strip height, held → arrived | layout shift as the alerts arrive, 390 / 1440 |
| --- | --- | --- |
| `main` (QA pass, line under the strip) | 46 → 84px | 0.0035 / 0.0004 |
| this branch before the #135 commit | 46 → 66px | 0.0114 / 0.0004 |
| this branch, long alert across the line | 66 → 66px | 0 / 0 |
| this branch, no alerts at all | 66 → 66px | 0 / 0 |

**Script per page** (gzip KB, live URL set as in production): `/` 32.4 (`main` 32.4), `/stations/san-mateo/` 25.1 (24.9), `/ride/151/` 25.4 (25.2), `/alerts/` 19.4 (19.1): `alertsFrom` and `staleWords` in the islands' shared `lib/alerts` chunk.

## Stubbed or deferred
- **Production doesn't send `alertsAsOf` / `alertsStale` until this merges** and `deploy-live.yml` deploys the service (it runs on pushes to `main` that touch `services/live`). Until then Station and Ride say "From 511" as before and claim no age either way (lost connection and device copy still say "Stale"); the PR's Pages preview reads production, so it shows that path. Now's strip needs nothing new: the line-wide alerts view already had its own header.

## Deviations from the spec
- **`services/live/README.md`** (outside this thread's paths): its Events table and Payloads say what the station and trip payloads, patches and freshness events now carry. It is the service's payload contract, and leaving it describing the old shape would mislead the next client.
- **The headline is one line too**, not only "Across the line" (#135 suggested either). At 390 the strip's text column is 270px and "Your route: 2 elevator alerts from 511" is 273px ("… 2 accessibility alerts …" 306px), so a headline could still wrap and move the tip. Screen readers read the whole text; the Alerts page has it whole.
- **"Across the line: nothing right now"** is new copy: the second line is always there, so the strip's height never depends on what 511 sends.
- **A stale strip keeps minor/major colours.** #157 asked to drop the OK state; an old copy of a major alert is still the best guess, and the age sits beside it.
- **`ct-nojs-only`, not `<noscript>`** (#131 offered either): Chromium under Playwright's `javaScriptEnabled: false` doesn't render `<noscript>` contents, so neither the e2e test nor `qa:browser --no-js` could see it. Real browsers render both.

## Known bugs and rough edges
- **Long titles are cut at 390**: "Across the line: Accessibility: Northbound el…". By design (#135); the strip links to Alerts.
- **A stale strip's age ticks** every 15 s ("Stale · 12 min" → "13 min"); one line, so nothing moves.
- **Station and Ride against an older service** can't tell an hours-old alerts copy while the connection is up (the pre-#158 behaviour), until the service deploys.

## Noticed outside scope
- #224: the map's Station sheet (`baymap/station.tsx`) words its notices "From 511" whatever the alerts' age; `alertsFrom` is ready for it.
