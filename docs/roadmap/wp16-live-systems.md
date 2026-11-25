# WP16 Map M2: Live for every system

Labels: `map`, `live`, `data`. Branch: `thread/live-systems` from `main`. Agent: any; this is mostly Go with careful arithmetic, so use a strong model.

You are one thread teaching the live service about every system the new map draws. It gains 511's regional feed (one request for every agency) and BART's own stop-time feed, and publishes two new views: `network` (every train: which line, how far along, how fresh, next stop) and `connections/<station>` (the next departures of each system a Caltrain station connects to). Caltrain's existing views don't change. Six open issues in the same code are fixed on the way. No screen changes. Read `CLAUDE.md` (the `services/live` paragraph especially), `docs/roadmap.md` › Map rework, `docs/live-service.md`, `services/live/README.md`, and the two documents below.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Systems, Trains, Area, Data: live, Open checks
- Plan: [`docs/superpowers/plans/2026-11-24-map-m2-live-systems.md`](../superpowers/plans/2026-11-24-map-m2-live-systems.md)

**Depends on:** WP15 merged (it reads `packages/data/generated/network.json`). Runs alongside WP17, which owns the map's web code; stay out of `apps/web/src/map/` and `apps/web/src/baymap/`.

**Secrets and keys:** the devbox needs none; everything is tested against recordings. The one recording runs as a workflow with the Actions secret `TRANSIT_511_API_KEY` (33 requests in ten minutes: ask the owner on this issue first whether that key is also in the service's pool). Production's keys stay in the Fly secret `TRANSIT_511_API_KEYS`. BART's feed needs no key. Never print a value.

**The rule that doesn't bend:** each 511 key stays inside its own 60 requests an hour, keys are used in plain round-robin, and nothing varies a request per key or works round a refusal. The whole service stays at or under 240 requests an hour, and under 0.9 of what the usable keys allow. If it doesn't fit, poll more slowly.

## You own

- `services/live/**`
- `.github/workflows/record-feeds.yml` (new)
- `packages/data/src/live/**` and its tests
- `apps/web/src/lib/positions.ts` and its test
- `docs/live-service.md`, `docs/data.md` › Live, `docs/handoff/live-systems.md`, `docs/handoff/live-systems-measurement.md`

## Milestones (one commit each, one PR at the end)

1. **Record and measure.** Task 1.
2. **The network file in Go.** Task 2.
3. **The three new feeds.** Task 3.
4. **Placing.** Task 4.
5. **The network view.** Task 5.
6. **The connections view.** Task 6.
7. **Poll, publish, serve, and the budget.** Task 7.
8. **Two Caltrain placing fixes.** Task 8.
9. **The browser client.** Task 9.
10. **Docs, handoff, verify.** Task 10.

## Done when

- [ ] `pnpm live:test`, `pnpm --filter @caltrip/data check` and `pnpm build && pnpm check` green.
- [ ] `pnpm live:dev` (replay, no key) serves `/now/network` with vehicles for Caltrain, BART and VTA, and `/now/connections/millbrae` with BART's next departures, all labelled illustrative.
- [ ] `DefaultIntervals().RequestsPerHour()` is 236; the fit for 5, 4, 3 and 1 usable keys is the plan's table, and is in the README.
- [ ] A 429 rests a key for ten minutes instead of counting toward retirement; with no usable key `/healthz` answers 503; `rateLimitRemaining` is gone.
- [ ] A fresh position is never overridden by an old copy of the stop times; a train before its first stop is at that station.
- [ ] The `station`, `trip`, `vehicles` and `alerts` wire formats are unchanged (`git diff main -- services/live/internal/merge/types.go` is empty).
- [ ] The measurement is in `docs/handoff/live-systems-measurement.md`: the regional feed's size, Caltrain's freshness in it, which operators publish positions or predictions, the share of ids matched, and what BART's licence allows.
- [ ] If memory needed a bigger Fly machine, the PR says so at the top with the monthly cost.
- [ ] Every vehicle and departure carries its source; nothing is guessed for a system whose feed is silent.
- [ ] The temporary workflow trigger is gone.

PR titled "live: every system's trains and connections", closing this issue, #153, #154, #155, #156, #159 and #161. After the owner merges and the service deploys, check `/healthz` and `/now/network` on production and say what you saw in a comment.
