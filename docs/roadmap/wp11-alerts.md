# WP11 Alerts, connected: a line-wide feed from the service, and alerts where riders are looking

Labels: `live`, `screen`, `infra`, `enhancement`. Branch: `thread/alerts-wired` from `main`. Agent: any.

Alerts are not connected, in two ways (checked 2026-11-13):

1. **Production isn't pointed at the live service.** `https://caltrip-live.fly.dev/healthz` reports `"source": "511"` with all three feeds fresh, but the repository variable `PUBLIC_LIVE_URL` is not set (the only variables are `R2_BUCKET` and `R2_PUBLIC_URL`), so `deploy.yml` builds with no live layer and `/alerts/` renders "which this site isn't connected to yet". This is an owner step (below), not code.
2. **Even with it set, alerts barely reach the app:**
   - The header badge counts fixture alerts (`apps/web/src/layouts/Base.astro`: `sortedAlerts()` is scenario-only), so it is always 0 in production.
   - `AlertsIsland` reads alerts from the saved origin's *station* stream. The service filters a station view's alerts to that station, its trains, its route or the agency (`services/live/internal/merge/merge.go` `stationView`), so "Across the line" never shows an alert at another station. There is no line-wide alerts topic.
   - Station pages and the map's Station sheet show notices only in the scenario (`lib/schedule.ts` `stationNotices`, `map/server.ts` `mapNotices`). Ride gets `TripView.alerts` and doesn't show them.

Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/live-service.md`, `services/live/README.md`, `docs/handoff/live-in-app.md`, `docs/screens.md` › Alerts, and `AlertCard`'s README.

**Depends on:** nothing; start now. Build and verify against `pnpm live:dev` (replay). Rebase on `main` before the PR. WP10 owns alerts inside Plan's rows; WP9 owns `LiveMap.tsx` and adds a `LineStrip` with an `alerts` prop on Now: whichever of WP9 and this package merges second passes the line-wide alerts to it.

## Where `main` is (2026-11-17)

- **Islands run on Preact compat** (#97); the kit still builds and tests on React 18 and 19. Check island behaviour in the built app, not only in kit tests.
- **Script:** `pnpm check` fails any page over 70 KB gzip (`script-size --max 70`). Pages sit at 14–28 KB (`/map` 43); keep each page you touch within 3 KB of its size on `main` and put the before/after table in the PR.
- **Layout shift is fixed and gated** (#105): every page is under 0.05 and Lighthouse CI fails a preview that goes over. Read `docs/handoff/hydration-cls.md` first: what the HTML shows before hydration takes the space of what replaces it (sized placeholders, `main.screen-tall`, `.ct-first-screen`). Anything you add follows that pattern; say your pages' CLS in the PR.
- **Motion:** use the grammar from #92 (Arrive, Depart, Glide, Roll, Signal, Carry; `packages/ui/src/components/motion.css`, `docs/handoff/motion.md`). Figures never fade.
- **Place search shipped** (#102) and SavedTrip carries the service's `stale` flag (#104).
- **`apps/web/src/pages/sw.js.ts` belongs to WP13** (#101). If the alerts page's offline copy needs the worker, say so on WP13's issue instead of editing it.
- **#94** (`TestRunPollsEachFeedOnItsInterval` flaky under `-race`) is in your paths: fix it if it is under an hour, and don't weaken the test to pass.

## Owner steps (not for the thread; say in the PR whether they were done)

- Set the repository variable `PUBLIC_LIVE_URL` to `https://caltrip-live.fly.dev` and re-run `deploy` on `main`.
- If production is served from a domain other than `caltrip.pages.dev`, name it on this issue: the service's `ALLOWED_ORIGINS` (`services/live/fly.toml`) allows only `caltrip.pages.dev` and its previews, and the thread adds the one you name. Don't guess one.

## You own

- `services/live/**` (the new topic, tests, README, `fly.toml` origins if the owner names one)
- `packages/data/src/live/**` and `packages/data/test/live.test.ts`
- `apps/web/src/islands/AlertsIsland.tsx`, `apps/web/src/pages/alerts.astro`
- `apps/web/src/layouts/Base.astro` and `apps/web/src/components/SiteHeader.astro`: the alerts count only
- `apps/web/src/islands/StationBoardIsland.tsx`, `apps/web/src/pages/stations/[id].astro`: the notice only
- `apps/web/src/islands/RideIsland.tsx`: the alerts block only
- `apps/web/src/map/sheets.tsx` (`StationSheet` notices); not `LiveMap.tsx`
- `apps/web/src/lib/alerts.ts` (new: ranking and matching shared by the screens), `apps/web/src/lib/live.ts` if the hook needs the new topic
- `docs/live-service.md`, `docs/screens.md` › Alerts and › Live, the clock and offline, `docs/facts.md` (#103 only), `docs/handoff/alerts-wired.md`

## Milestones (one commit each, one PR at the end)

1. **Service: an alerts topic.** `GET /sse/alerts` and `GET /now/alerts`: every current and planned alert on the line, unfiltered, with the same header (`asOf`, `stale`, `source`) and the same patch protocol as the other views. Staleness follows the service-alerts feed's own interval (10 min), not trip updates. No extra 511 requests: it serves what the poller already has (58 of 60 an hour stays 58). Tests beside the existing ones, using the recorded `servicealerts.pb` files; `/healthz` unchanged. README and `docs/live-service.md` list the topic.
2. **Client.** `resolveTopic("alerts")`, an `AlertsView` type, normalisation and patching in `packages/data/src/live/views.ts`, and tests. The fixture fallback gains the same view for the scenario.
3. **Alerts page.** `AlertsIsland` follows the alerts topic:
   - "On your trips": alerts naming either station of the saved trip, a train that serves the pair in the next few hours, or the whole agency. "Across the line": the rest that are current. "Planned": as now.
   - Each card says where: station names, train numbers, or "Whole line". Elevator alerts (511 names the elevator as the stop; see `packages/data/src/live/client.ts`) read as "Elevator at San Mateo, northbound".
   - **No alerts is a state, not a blank:** "No alerts from 511 right now" with when it was last checked. Today 511 often has none.
   - Can't reach the service: the device's last copy, marked stale with its age, or the current "can't reach" copy with the caltrain.com link.
   - Move the island's inline styles into a CSS module.
4. **Header badge.** The count of current alerts on the rider's saved trip, from `/now/alerts`, fetched once after load by a small inline script (no React, under 1 KB gzip; no polling on pages that don't otherwise subscribe). It writes the number into the TabBar's badge and its accessible name ("Alerts, 2 on your trip"). No live service, offline or scenario: today's behaviour. Never a fixture count in a production build.
5. **Where riders are looking.**
   - Station page: live notices for that station (not train-specific, not planned) above the board from the stream `StationBoardIsland` already holds, replacing the scenario-only notice outside the scenario. Labelled "from 511", linked to `/alerts`.
   - Map Station sheet: the same notices, with the sheet's Provenance line corrected (it says notices are fixture values).
   - Ride: `TripView.alerts` under the header as compact `AlertCard`s.
   - Now's status strip (`lib/hero.ts` `routeStatus`) keeps reading the station view; check it agrees with the Alerts page's "On your trips" for the same pair, and share the matching in `lib/alerts.ts`.
6. **Guards.** `apps/web/scripts/honest.mjs` still fails a production `dist/` holding any fixture alert. A build without `PUBLIC_LIVE_URL` keeps the honest "not connected" copy, but reword it so it reads as a site state, not a to-do.
7. **Specs and handoff.** Include #103: `docs/screens.md` › Live, the clock and offline still says SavedTrip can't pass LiveDot's `stale`, and `docs/facts.md` still lists the kit's old HeritageLine and Legend wording; correct both rows and their date.

## Done when

- [ ] `pnpm live:test` green with the new topic's tests; `sse-smoke.sh` passes against `/sse/alerts` locally.
- [ ] Against `pnpm live:dev`: the Alerts page lists an alert at a station that is not on the saved trip under "Across the line"; the header badge matches "On your trips"; a station page and its map sheet show the same notice; stopping the service turns everything stale without inventing or dropping alerts.
- [ ] The empty state renders when the feed has no alerts.
- [ ] Every page you touch within 3 KB of `main` and its CLS not higher: the header count and station notices don't move the page when they arrive. Table in the PR.
- [ ] `pnpm build && pnpm check` green; `actionlint` clean if a workflow changed.
- [ ] Screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of Alerts (with alerts, empty, stale, not connected), a station page with a notice, a ride page with an alert and the map Station sheet, at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] On the PR's preview URL, built with `PUBLIC_LIVE_URL` if the owner has set it: `/alerts/` shows 511's alerts or the empty state, not "not connected". If the variable is still unset, say so in the PR instead of claiming it.
- [ ] `docs/handoff/alerts-wired.md` from the template.

PR titled "alerts: a line-wide feed, the header count, and notices on Station, Ride and Map", closing this issue and #94 (if fixed) and #103.
