# Handoff — `data` thread

Harvested verbatim from the thread's pull-request description (PR #17, merged) on 2026-10-28; the thread never wrote a handoff. Source material for pass 3; move anything still true into the specs and delete this file at the end of the pass.


## PR #17

Adds `packages/data` (`@caltrip/data`) per `docs/data.md` and wires `@caltrip/web` to it without changing the UI.

### What's in it
- **Types** (`src/types.ts`): Station, Train, Departure, Alert, Connection, VehiclePosition, Fare, RealtimeSnapshot. Every screen-bound object carries `provenance`.
- **Schedule**: `generated/caltrain.json` built from 511's real Caltrain GTFS (operator `CT`, feed 20260922). It has 31 stations, 260 trips, zone fares and shapes simplified to 4 m. It's written one record per line so feed updates read as diffs. Regenerate with `pnpm --filter @caltrip/data gtfs` (key from env or `apps/web/.env`, one request of the hourly quota).
- **Queries** (`src/gtfs/query.ts`): `departures(from, to, at)`, `stopsBetween`, `fare` and `positionsAt` (interpolated along shapes). They handle holiday calendars and after-midnight trains.
- **Live** (`src/live/`): GTFS-RT + SIRI fetchers, `toSnapshot` (stop times → delays at stations, vehicles → between/fraction, alerts), `mergeDepartures`, and a replay mode used when there's no key. Server-only entry `@caltrip/data/live`.
- **Fixture** (`src/fixtures/scenario-2026-10-22.ts`): the scenario as plain literals, so islands can import it without the GTFS. Tracks, delays, vehicles, alerts and connection times are `illustrative`.
- **Web**: `index.astro` computes the hero train at build time and passes it to `NowCard` as props. Rendered HTML is unchanged, and the island bundle is 3.5 KB with no schedule JSON in it.

### Tests
37 vitest tests (`pnpm --filter @caltrip/data check`):
- **Required case:** `departures(SF, Palo Alto, 2026-10-22T17:57-07:00)` returns 526, 154, 428 first, each with `provenance: "illustrative"`. Without the real-time layer the same rows come back as `schedule`.
- **Scenario vs GTFS:** every train time, stop, fare and vehicle placement in the fixture is checked against the generated schedule. All of them match.
- **Live client:** tested against 511 feeds recorded on 2026-10-23 (`test/fixtures/511/`). These are also usable by `services/live`.
- **Other coverage:** the parser on a synthetic feed, plus holidays, DST and after-midnight trains.

`pnpm build && pnpm check` are green locally.

### Notes for review
- **"Express SF–SJ in 59 min"**: the GTFS's fastest Express takes **60 min**. I left that fact out of code until it's re-sourced.
- **Highway 17 Express** is 511 operator **`CR`**, not `SC` (`SC` is VTA). `docs/data.md` is corrected.
- **Tracks**: Caltrain's SIRI StopMonitoring has no platform names today. `withStopVisits` picks them up if 511 adds them.
- **Alerts and the 2027 fare change** are labelled `illustrative`. Neither the GTFS nor a live feed carries them.
- **Spec additions**: `Station` gained `provenance`. `Departure.departs`/`arrives` are always the published times, and lateness lives in `delayMinutes` (`0` = confirmed on time).
- **Station ids** are name slugs (`san-jose-diridon`, `millbrae`). Holiday trips like `M143` print as `143` and keep the full id in `tripId`.
- **Not yet done**: station facilities are empty (no source yet; elevator *presence* is in the GTFS, status is live), and connecting operators (VTA, BART, ACE, …) are not parsed yet.

## Still open at pass 3 planning (2026-10-28)

- `apps/web/src/data` still hand-codes stations, zones and fares; four zones disagree with the GTFS (#33). Moving the screens onto this package is #35.
- No last/first-train query yet; needed for the late-night takeover (#38).
- No browser-safe live client; the SSE client is #41.
- Station facilities and connecting operators are still not parsed (Phase 5 in `docs/threads.md`).
- "Express SF–SJ in 59 min" is still unsourced (#50).
