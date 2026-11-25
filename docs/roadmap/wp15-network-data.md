# WP15 Map M1: Network data and Bay tiles

Labels: `map`, `data`, `infra`. Branch: `thread/network-data` from `main`. Agent: any.

You are one thread building the data the new map stands on: every rail and ferry system a Caltrain rider can change to (lines with their stops in order, stations, which Caltrain stations connect to what), refreshed weekly from 511's regional GTFS, and basemap tiles for the whole Bay. No screen changes except a station page's connection cards and a 404 page. Read `CLAUDE.md`, `docs/roadmap.md` › Map rework, `tools/map/README.md`, and the two documents below.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Systems, Stations, Data: the network, Open checks
- Plan: [`docs/superpowers/plans/2026-11-24-map-m1-network-data.md`](../superpowers/plans/2026-11-24-map-m1-network-data.md)

**Depends on:** nothing. It is the first of six map packages; WP16 and WP17 start when this merges.

**Secrets:** the devbox needs none. The first real build and the tiles run as GitHub Actions workflows that hold `TRANSIT_511_API_KEY` and the R2 credentials the `tiles` workflow already uses. Use those names; never print a value.

## You own

- `tools/map/**`
- `packages/data/src/network/**`, `packages/data/generated/network.json`, `packages/data/generated/network-timetables.json`, `packages/data/test/network.test.ts`, the `exports` of `packages/data/package.json`, one line in `packages/data/src/index.ts`, and the two new optional fields of `Connection` in `packages/data/src/types.ts`
- `.github/workflows/network-refresh.yml` (new) and `.github/workflows/stops.yml` (deleted)
- `apps/web/public/map/dev.pmtiles`, `apps/web/public/places/stops.json`, `apps/web/src/map/data/connections.json`, `apps/web/public/map/connections/**`
- `apps/web/src/lib/places.ts`, `apps/web/src/pages/404.astro`, the `activate` handler of `apps/web/src/pages/sw.js.ts`, and the connection cards in `apps/web/src/pages/stations/[id].astro` and `apps/web/src/islands/ConnectionListIsland.tsx`
- `docs/data.md`, `docs/map.md` › Data, `docs/handoff/network-data.md`

## Milestones (one commit each, one PR at the end)

1. **Network types in `@caltrip/data`.** Task 1.
2. **The builder's core.** Task 2.
3. **One CLI, three files, and the checks.** Task 3.
4. **Connections from a current weekday and Saturday.** Task 4.
5. **Tiles for the Bay.** Task 5.
6. **The weekly refresh, and the first real build.** Task 6.
7. **Place search survives a missing stops file; a real 404.** Task 7.
8. **Specs and handoff.** Task 8.

## Done when

- [ ] `pnpm build && pnpm check` green; `pnpm --filter @caltrip/map-tools check` prints every budget (network ≤ 150 KB gzip, timetables ≤ 60 KB, stops ≤ 15 KB, dev tiles ≤ 2 MB, hosted tiles ≤ 40 MB).
- [ ] `packages/data/generated/network.json` is committed from a real 511 build, with lines for Caltrain, BART, VTA light rail and Muni Metro, and the handoff's table says what the feed held for ferries, ACE and Capitol Corridor.
- [ ] Millbrae connects to BART; San Jose Diridon and Mountain View to VTA; the 450 m rule and `tools/map/interchanges.json` are the only sources of that.
- [ ] A rebuild from the same feed is byte-identical.
- [ ] The hosted tiles cover lon −123.1…−121.2, lat 36.9…38.3 and production's map still loads.
- [ ] The temporary workflow trigger is gone; `network-refresh` is the only weekly job for this data.
- [ ] On the PR's Pages preview: `/stations/?q=fremont` lists BART stations, an unknown path answers 404, and a station's connection cards name their days.
- [ ] Nothing typed by hand: every stop, line and time in a generated file comes from the feed its `about` names.
- [ ] `docs/handoff/network-data.md` from the template, with the two open checks this package owns answered.

PR titled "map: network data for every system, and tiles for the Bay", closing this issue, #128, #137 and #164. Say in it that PR #129 can be closed in its favour.
