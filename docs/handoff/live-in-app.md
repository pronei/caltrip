# Handoff — `live-in-app` thread (WP4, #70, closes #65)

Live data in the app, the service on Fly.io, the rider's own clock, and offline. Screenshots: [`live-in-app/`](live-in-app/).

## Shipped

**The switch.** `PUBLIC_SCENARIO=1` (build or dev time) runs the labelled fixture scenario: Thursday, October 22, 2026, 5:57 PM, with its illustrative tracks, delays, alerts, connection times, facilities and Diridon platform plan, rendered into the HTML as before. It is off unless set; `.github/workflows/deploy.yml` never sets it, so production, previews and `pnpm dev` run on the real clock. A scenario build carries `<meta name="caltrip-scenario">`. `apps/web/src/lib/mode.ts` holds `SCENARIO`, `LIVE_URL` and `ACCEPT_REPLAY`.

**Service and client edges (#65).** `services/live/internal/sse/handler.go`: a named `heartbeat` event (`{"now"}`, the service's clock, no id) at once and every 15 s instead of a `: ping` comment; an unknown station or train's stream is a 200 with one `not-found` event (`/now` stays 404). `packages/data/src/live/browser.ts`: marks the view stale and reopens the stream after 45 s with nothing (`silenceMs`), takes `clockOffsetMs` from heartbeats, stops on `not-found` (or when a probe of `/now/...` after a fatal error is a 404). The fixture fallback is opt-in and lazy: `fallback: await loadFixtureView()`; by default there is none. Tests: `internal/sse/broker_test.go` (`TestHeartbeat`, `TestNotFound`), `internal/server/server_test.go`, `packages/data/test/live.test.ts`.

**Per-feed polling.** `services/live/internal/server/intervals.go`: trip updates every 90 s, vehicle positions every 5 min, alerts every 10 min, 58 requests an hour (`POLL_TRIP_UPDATES`, `POLL_VEHICLE_POSITIONS`, `POLL_SERVICE_ALERTS`; `POLL_INTERVAL` sets all three), stretched together if they'd pass `QUOTA_PER_HOUR`. A feed is stale once its next poll is 90 s overdue (`merge.Feed.Stale`); station and trip views follow trip updates, the vehicles view follows vehicle positions. `/healthz` shows each feed's interval and the hourly cost. Tests: `intervals_test.go` (`TestDefaultIntervalsFitTheQuota`, `TestTripUpdatesNotStaleBetweenPolls`, `TestRunPollsEachFeedOnItsInterval`), `merge_test.go` (`TestStaleFollowsPollInterval`).

**Fly.io.** `services/live/fly.toml` (app `caltrip-live`, `sjc`, one always-on Machine, restart always, `/healthz` check, 1000-connection limit for SSE, `ALLOWED_ORIGINS` for `caltrip.pages.dev` and `*.caltrip.pages.dev`, `REQUIRE_511_KEY=1` so production exits rather than replay). Wildcard origins in `internal/server/http.go`. `.github/workflows/deploy-live.yml`: PRs touching the service validate `fly.toml` against the platform; pushes to `main` deploy with `--ha=false`, check there is exactly one Machine, and run `services/live/scripts/sse-smoke.sh` through Fly's proxy (first event within 5 s, heartbeats every 15 s with no gap over 25 s, the stream still open after 60 s). Skips with a notice without `FLY_API_TOKEN`. ADR 0001 accepted; README › Deploy › Live service lists the owner's steps.

**The rider's clock (4a).** Pages bake in no moment. Without script, Now, Plan and each Station show the whole day's trains, weekdays and weekends (`components/DayTimes.astro` in `<noscript>`, typical dates chosen at build time from the calendars); Timetable shows both whole days; Ride its stops. After hydration islands read the clock (`lib/live.ts` `useNow`) and work from the station's `/schedule/<id>.json`: `lib/board.ts` (`boardAt`, `liveBoard`), `lib/hero.ts` (`heroAt`, `withLive`, `tipFor`, `routeStatus`), `lib/trips.ts`, `lib/runs.ts`. Ride pages now exist for every train in the feed and pick the run that matters now; a northbound train rides the saved pair the other way. Test: `apps/web/test/real-clock.test.ts` (Diridon and SF→PA at Thursday 5:57 PM, Thursday 7:40 AM, Saturday noon, and 12:01 AM Saturday, against the whole-schedule queries).

**Subscribe after hydration.** `lib/live.ts` `useLive(topic)`: one stream per topic per page shared by islands, the client a lazy chunk (`lib/live-client.ts`). Now (`SavedTripIsland`, `NowDeskIsland` from 960px), Station (`StationBoardIsland`), Ride (`RideIsland`), Map (`LiveMap`: 511's positions over the timetable's estimates, `map/timetable.ts` `withLiveVehicles`) and Alerts (`AlertsIsland`, built only when `PUBLIC_LIVE_URL` is set). Values are matched to the run by train and scheduled instant.

**Honest labels.** LiveDot with the service's `stale` flag and age; Provenance "Live from 511, updated 40 s ago" or "From the published timetable"; a replay (dev only) is labelled illustrative and the page clock follows the recording. A build shows only `source: "511"`. `apps/web/scripts/honest.mjs` (run by `pnpm check`) fails if a production `dist/` holds any fixture alert, notice, track, delay, connection time, facility or the scenario's moment; `--all` shows it catching a scenario build (483 hits).

**Offline.** `/sw.js` is generated per build (`src/pages/sw.js.ts`): cache `caltrip-<feed>-<build>`, older ones deleted on activate; keeps `/timetable/` (on install), visited pages, only the last-visited station, the four latest `/schedule/*.json` and `/_astro/*`; unkept pages fall back to `/timetable/` offline. Base registers it everywhere and sends it the page's resources (twice, for lazy chunks). Islands keep their last live copy in `localStorage` (6 h) and show it stale with its age when the service can't be reached. OfflineBanner under the header on every page (Base, inline script), copy "Offline · timetable saved Fri 13, live times as of 12:56 PM" or "Offline · showing what's saved on this device" (kit README and preview updated).

## Stubbed or deferred

- **First deploy and `PUBLIC_LIVE_URL`.** The deploy runs when this PR merges (it touches `services/live/**`). Then the owner adds the repository variable `PUBLIC_LIVE_URL = https://caltrip-live.fly.dev` once `/healthz` says `"source": "511"`, and re-runs `deploy` on `main`. Until then the site shows the schedule only, labelled.
- **Live values on Plan and Timetable.** Not in scope (the brief names Now, Station, Ride and Map); both run on the clock, schedule only.
- **The map's Station tier board** stays schedule only; the station page has the live board.

## Deviations from the spec

- `docs/threads.md` 3.2/4.4 had the client fall back to the fixture: it now shows nothing, or this device's last copy (stale), because nothing illustrative may reach production. `docs/live-service.md` edited.
- The Station header's LiveDot moved under the board (it changes after hydration). A live Now hero's LiveDot sits under the card, not in the eyebrow (#85). `docs/screens.md` edited.
- Connections without the scenario are the GTFS routes (no times) as a plain list with LogoWells, no island: an accordion with nothing to open isn't worth 4 KB.
- Staleness is per feed, so a view's `asOf` is its own feed's, not the oldest of three (`services/live/README.md` edited).

## Known bugs and rough edges

- On the dev server, offline pages can't hydrate (Vite's unhashed dev modules aren't cached); a build works. Use `astro preview` to check offline.
- The map draws 511's positions every 5 min (the quota); between updates trains stand still and LiveDot says how old they are.
- A device's old live copy is matched to today's runs by scheduled instant, so a copy from yesterday shows nothing (by design).

## Noticed outside scope

- #85 (kit): SavedTrip/DayPart can't pass LiveDot's `stale`; `docs/kit.md` quotes the old OfflineBanner copy.
- #86 (data): `docs/data.md` still describes the fixture-only build.

## Script per page (gzip KB, `pnpm --filter @caltrip/web size`, against `main` @ `1c99625`)

| route | main | now | what grew |
| --- | --- | --- | --- |
| `/` | 79.8 | 84.7 | NowDeskIsland (+2.9, hydrates only from 960px), useLive/useNow (+1.3), inline offline script (+1.0) |
| `/plan/` | 77.6 | 79.2 | clock hook, inline offline script |
| `/timetable/` | 78.4 | 79.4 | inline offline script (the island lost its own worker code) |
| `/stations/<id>/` | 75.1 | 78.9 | useLive/useNow, LiveDot + Provenance in the island, inline offline script |
| `/ride/<n>/` | 74.9 | 78.7 | useLive/useNow, LiveDot + Provenance, inline offline script |
| `/map/…` | 98.7 | 100.4 | useLive, inline offline script |
| `/alerts/` | 0 | 1.1 | inline offline script only (with `PUBLIC_LIVE_URL` set it gains AlertsIsland) |

The live client itself is 1.9 KB, `lib/board.ts` 0.7, `lib/hero.ts` 1.4: lazy chunks loaded after hydration, not in any page's first script. Every island page is past 70 KB, as before (D2; WP5 revisits).

## Verification

`pnpm build && pnpm check` green (71 data tests, 85 web tests, 0 type errors, `honest.mjs` clean on 388 files), `pnpm live:test` green, `pnpm ds:build` green, `actionlint` clean. Playwright + `@axe-core/playwright` (WCAG 2.2 A/AA) on 13 routes (Now, Plan, Timetable, Alerts, Stations, three station pages, two ride pages, three map tiers) at 390×844 and 1440×900 in both themes: 52 runs clean, Archivo loaded on all. Against `pnpm live:dev`: fresh, stale (service stopped) and offline states in both themes. Against a build (`astro preview`, `context.setOffline`): `/timetable/` and the last-visited station render from cache, the station board works out departures from the cached schedule file, an unkept station falls back to the timetable, a build with `PUBLIC_LIVE_URL` shows the device's last live copy "Stale · 12 min" with "this device's last copy from 511, not current". JavaScript off: Now, Station, Plan, Timetable and Ride show the schedule with no countdowns. `sse-smoke.sh` against the local service: first event at 0 s, heartbeats 15 s apart, open 30+ s.
