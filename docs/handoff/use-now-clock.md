# Handoff — `use-now-clock` thread (#196)

Countdowns follow the service's clock, not the device's. PR "live: countdowns follow the service's clock, not the device's" closes #196.

## Shipped

- **`apps/web/src/lib/live.ts`**
  - `nowOffsetMs(live)`: the service's clock as an offset to the device's, to the second. It is the heartbeat's measure (`Live.clockOffsetMs`) with 511 or a replay, else a replay's `offsetMs`, else 0. It's the same rule as the map's `baymap/network.ts` › `pageOffsetMs`.
  - `useNow(live)` counts from it. With an offset, the minute tick is its own timer on the service's minute (the first at the next boundary, then every 60 s). On the device's own clock (offset 0) it still uses the shared `onMinute`, and in the scenario neither.
- **Every island through `useNow`:** Now (hero, saved trip), the desk, Station boards, Plan, Ride, Alerts, and the map's Station view (`baymap/station.tsx`, from its station stream). None compared `useNow` with `Date.now()`; comments that said "the rider's clock" now say the service's.
- **Tests**
  - `apps/web/src/lib/live.test.ts`: `nowOffsetMs`; a phone five minutes fast reads the service's time; the device's clock before the first heartbeat, then the service's; the tick on the service's minute; jitter under half a second doesn't move the clock.
  - `apps/web/e2e/clock.spec.ts`: Palo Alto's board on a device five minutes fast reads the same countdowns as on a right one. It fails on `main` ("in 7 min" against "in 12 min").
- **Docs:** `docs/screens.md` (what "now" is, the minute tick, live values).

## Stubbed or deferred

- `baymap/network.ts` › `pageOffsetMs` and `nowOffsetMs` are the same rule written twice. `pageOffsetMs` also chooses which stream (network or vehicles). Making it call `nowOffsetMs` is a one-line change in the map's paths. It's left for the map's next package, so as not to touch `network.ts` while WP22 (#203) carries `rank` through it.

## Deviations from the spec

None. The issue's fix is as written, plus the minute tick, which the offset would otherwise have dropped.

## Known bugs and rough edges

- Before the first heartbeat (the first second or so after hydration, or with no live service) the clock is still the device's, so a wrong device clock shows wrong countdowns until the stream connects. There's nothing better to go on.
- A heartbeat whose measure straddles a half second (for example −299.5 s and −300.5 s) can move the clock by one second between heartbeats and re-arm the timers. That is harmless: the next 15 s tick lands as usual.

## Noticed outside scope

Nothing new.
