# WP4 Live in the app, deployed on Fly.io, and offline

Labels: `pass-3`, `live`, `screen`, `map`. Branch: `thread/live-in-app` from `main`. Agent: any.

You are one thread doing what `docs/threads.md` planned as tasks 3.2 and 4.4, plus #65. Read `CLAUDE.md` (or `AGENTS.md`), `docs/roadmap.md` › Sizing rules, `docs/live-service.md`, `docs/data.md`, `docs/screens.md`, `docs/map.md` and issue #65. The acceptance lists for 3.2 and 4.4 in `docs/threads.md` apply.

**Depends on:** WP1 and WP2 merged; #66 merged. Go on the devbox (WP3, #64); if it is missing, use the workaround in `services/live/README.md`.

## You own

- `apps/web/**`, map included, except `astro.config.mjs` and `wrangler.*`
- `packages/data/src/live/**` and its tests; `services/live/**` (including `fly.toml`)
- `.github/workflows/deploy-live.yml`; the `PUBLIC_LIVE_URL` line in `.github/workflows/deploy.yml` and `apps/web/.env.example`
- `docs/adr/0001-live-hosting.md` (status only), README.md › Deploy (the live section)
- `packages/ui/src/components/OfflineBanner/**` (copy only)
- `docs/live-service.md`, `docs/screens.md` › live and offline sections

## Milestones (one commit each, one PR at the end)

1. **Client and service edges (#65).** The service sends a named heartbeat or periodic `freshness`; the client marks the view stale when nothing has arrived for about 45 s, and stops retrying a topic the service says doesn't exist. Tests on both sides.
2. **Per-feed poll intervals.** The service polls all three 511 feeds together, so the 60 requests an hour quota forces 180 s and data reads stale for half of every cycle. Give each feed its own interval, defaulting to trip updates every 90 s, vehicle positions every 5 min and alerts every 10 min (58 requests an hour), still checked against `QUOTA_PER_HOUR`. Staleness is judged per feed. Never rotate keys to get round the quota.
3. **Deploy on Fly.io (owner decision, 2026-11-11).** `services/live/fly.toml`: one Machine in `sjc`, `auto_stop_machines = "off"`, restart always, no HA (exactly one poller), a health check on `/healthz`, `ALLOWED_ORIGINS` set to the Pages origins. `.github/workflows/deploy-live.yml` runs `fly deploy` on pushes to `main` that touch `services/live/**` or the generated schedule, and skips cleanly when `FLY_API_TOKEN` is unset. The 511 key is a Fly secret (`fly secrets set`), never in the repo. The web build reads `PUBLIC_LIVE_URL`; unset, the app stays on the labelled fallback. Check that SSE heartbeats arrive inside Fly's 60 s proxy idle timeout and that events aren't batched. Mark the ADR accepted, and write in README › Deploy exactly what the owner creates in Fly.io and GitHub. If the owner's Fly account and token don't exist yet, prove the config with `fly config validate` and leave the first deploy as one documented step.
4. **Subscribe after hydration.** Now, Station, Ride and Map use the browser client. The HTML still renders the schedule first and works with JavaScript off.
5. **Honest labels.** LiveDot shows freshness. Every value says live, stale (with age) or schedule. Nothing illustrative appears where the feed has a value.
6. **Offline.** `sw.js` keeps `/timetable` and the last-visited station; last live times are shown with their age and labelled stale; versioned cache, old caches deleted on a new deploy. OfflineBanner driven by `sw.js` and `navigator.onLine`, copy finalised in the kit and the app.

## Done when

- [ ] Tested against `pnpm live:dev` (replay) and against a stopped service (fallback).
- [ ] A test shows the default intervals stay at or under 60 requests an hour, and that trip updates are not marked stale between polls.
- [ ] Either a preview deploy showing live values from the Fly.io service, or a validated `fly.toml` and the one remaining owner step written down. No credentials in the repo or the PR; `actionlint` passes.
- [ ] Screenshots of fresh, stale and offline states in both themes.
- [ ] Offline, via Playwright `context.setOffline`, `/timetable` and the last-visited station render from cache.
- [ ] Script per page recorded; say what the live client added.
- [ ] `pnpm build && pnpm check` and `pnpm live:test` green; Playwright and axe (WCAG 2.2 A/AA) clean on every route at 390×844 and 1440×900 in both themes, run once at the end.
- [ ] `docs/handoff/live-in-app.md` from the template.

PR titled "live: wired into the app, deployed on Fly.io, offline", closing this issue and #65.
