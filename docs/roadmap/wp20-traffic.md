# WP20 Map M6: Traffic

Labels: `map`, `screen`, `live`, `infra`. Branch: `thread/traffic` from `main`. Agent: any.

You are one thread adding a traffic layer to the new map: a switch that shows which freeways and highways are slower than usual, cars only, under every transit line. The source is TomTom. The live service fetches TomTom's flow tiles for the Bay on a timer, keeps the slow stretches of major roads, and serves one small file; the page draws it. The key stays on the server and no rider's browser talks to TomTom. Read `CLAUDE.md`, `docs/roadmap.md` › Map rework, `docs/handoff/new-map.md`, `services/live/README.md`, and the two documents below.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Traffic, Open checks
- Plan: [`docs/superpowers/plans/2026-11-24-map-m6-traffic.md`](../superpowers/plans/2026-11-24-map-m6-traffic.md)

**Depends on:** WP17 merged. Runs alongside WP18 and WP19.

**Two things the owner confirms before any code (Task 1), written as a comment on this issue:**

1. The key's real free allowance of flow-tile requests a day (TomTom's pages have given 50,000 a day and 2,500 a month), and that the key is for the Traffic API's vector flow tiles.
2. That TomTom's terms allow its traffic over a map that isn't TomTom's, and a server holding a reduced copy for a few minutes.

If the allowance is too small for an update at least every 15 minutes, or the terms forbid the server copy, stop and say so here; if they forbid a non-TomTom map, the layer doesn't ship.

**Secret:** `TOMTOM_API_KEY`, a Fly secret the owner sets (`fly secrets set TOMTOM_API_KEY=… --app caltrip-live`). The devbox needs none: without it the service serves a small hand-drawn sample, labelled illustrative. Never print the value; never commit TomTom's data.

## You own

- `services/live/internal/traffic/**` (new), `services/live/testdata/traffic/**` (new), and in `services/live`: the `/traffic` route in `internal/server/http.go`, the `traffic` line of `/healthz`, the env in `cmd/live/main.go`, `fly.toml`'s comments, the Dockerfile's sample line, `go.mod`, `README.md`
- `packages/ui/src/tokens/tokens.json` (the four `traffic-*` colours) and their test
- `apps/web/src/baymap/{traffic,trafficLayers,TrafficRow}.*` (new), `trafficPaint` in `style.ts`, one row in `sheets.tsx`, the mount and attribution in `apps/web/src/islands/BayMap.tsx`
- `apps/web/e2e/map-traffic.spec.ts`, `apps/web/e2e/fixtures/traffic.json`
- `docs/map.md` › Traffic, `docs/facts.md` (the source line), `docs/handoff/traffic.md`

## Milestones (one commit each, one PR at the end)

1. **The two confirmations.** Task 1 (a comment and the handoff, no code).
2. **Fetch and reduce TomTom flow tiles.** Task 2.
3. **The refresh, with a daily cap.** Task 3.
4. **`GET /traffic`.** Task 4.
5. **The traffic ramp, and the file on the page.** Task 5 (two commits: kit, then app).
6. **The layer and its switch.** Task 6.
7. **Browser tests, docs, handoff.** Task 7.

## Done when

- [ ] The two confirmations and the clauses they rest on are on this issue and in the handoff.
- [ ] `pnpm build && pnpm check && pnpm live:test` green; the map pages' first script still at or under 70 KB gzip.
- [ ] Only motorways and major roads under 75% of free-flow speed are in the file, in four steps; the file is at or under 150 KB gzip.
- [ ] 25 tiles a refresh, every 3 minutes, only while someone has asked for the file in the last 15 minutes; a daily cap that survives restarts; a refusal from TomTom backs off for 15 minutes.
- [ ] A refresh that fails part-way never replaces the last complete file.
- [ ] No error, log line, Sentry event or `/healthz` field contains the key or a query string.
- [ ] The layer is off at first, sits under every transit layer, and dims nothing. On, the sheet says "Traffic from TomTom, N min ago" and TomTom is credited beside OpenStreetMap.
- [ ] The four steps differ in width and in words as well as colour; the ramp passes 3:1 against land and roads and stays away from `signal`.
- [ ] When traffic can't be had the row says so and the map is otherwise unchanged. The page makes no request to TomTom.
- [ ] `apps/web/e2e` passes at both sizes; Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, with the layer on.
- [ ] `docs/handoff/traffic.md` from the template. After the owner merges and sets the secret, production is checked (`/healthz`'s `traffic`, the layer against a traffic map at the same minute) and the result is a comment here.

PR titled "map: a traffic layer for slow roads", closing this issue. Don't republish the Design System.
