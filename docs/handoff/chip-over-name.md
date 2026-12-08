# Handoff — `chip-over-name` thread (#187)

A Caltrain train's chip no longer sits on a station's name: each chip finds a spot beside its dot that keeps clear of the names the map placed and of the other chips.

## Shipped

- `apps/web/src/baymap/chips.ts` › `chooseSides`, `chipBox`, `homeSide`: the spots (own side, other side, above, below, four corners), what each costs (names touched, names under the chip's middle, other chips), and a repair pass that moves two chips together, so one placed first can make way.
- `apps/web/src/baymap/controller.ts` › `placeChips`, `namesUnder`: each frame reads the chips' widths before any write, asks the map which names a spot meets (`queryRenderedFeatures` on `station-names` and `system-stop-names`, less their 3 px padding) 250 ms after `idle` and at most once a second while the map is still (never while it moves), and writes `data-side`.
- `apps/web/src/baymap/BayMap.module.css`: `.trainLabel` drawn for every `data-side`, the picked train's 7 px off its badge on each; with no `data-side` yet, the direction decides as before.
- Tests: `chips.test.ts` (sides, corners, depth, the Hillsdale pair, boxes), `controller.test.ts` (`data-side` written; dots skipped; kept between looks), `e2e/map-badge.spec.ts` (the picked chip 7 px off its disc on any side).
- Spec: docs/map.md › Caltrain's trains › Where the chip sits, and the Collisions bullet.
- Screenshots of the busy stretch, Dec 1 2026 at 5:57 PM, from the published timetable: `docs/handoff/chip-over-name/` (`before-*` is `main` at 29c615d, `after-*` this branch).

## Stubbed or deferred

- Nothing.

## Deviations from the spec

- The issue suggested M4 (#177) as the place for this. M4 shipped without it, so it is done here on its own, in the chips' files and the controller, not `islands/BayMap.tsx`.

## Known bugs and rough edges

- Station marks don't count: a chip may sit on part of one (at Bay, 1440×900, 152 touches 22nd Street's mark). Counting them made the names worse, since their collision boxes are big.
- Where every one of the eight spots covers a name, the least-covered one is taken and a name stays partly covered until the train moves on. Not seen at the opening zooms on Dec 1 at 5:57 PM.
- While the map zooms, a chip can cover a name until the map settles (a pan carries both together).
- A look costs about 6 ms at Bay, 1440×900 (76 queries), and 25 ms the first time, on this devbox. Under Lighthouse's 4× CPU slowdown the first one may be a long task: watch the PR's Lighthouse TBT for `/map/`.

## Noticed outside scope

- None.
