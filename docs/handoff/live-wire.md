# Handoff — `live-wire` thread

Task 3.1 (#41), lane C. The web app can follow live data with one import, whether or not there is a 511 key and whether or not the service is running. Delete this file at the end of the pass once the specs carry what is still true.

## Shipped

- **Browser client:** `packages/data/src/live/browser.ts`, exported as `@caltrip/data/live/browser`.
  - `subscribe(topic, options)` takes a station id, a train number or `"vehicles"`. It returns `{ getSnapshot, listen, close }`, shaped for `useSyncExternalStore` (React 18 and 19).
  - State is `{ status, view, asOf, stale, source, lastEventId }`.
  - Resume uses `Last-Event-ID`: the browser sends it on its own reconnects, and the client passes `?lastEventId=` when it reopens itself (backoff 3 s → 60 s).
  - `fetchNow(topic)` gives a first paint plus its event id (pass it as `initial`).
  - ~4 KB gzip. A test walks the import graph to keep Node, protobuf and the schedule JSON out.
- **Payload types and patch logic:** `packages/data/src/live/views.ts`. These are the service's views with train numbers as numbers, plus `applyPatch` / `applyFreshness`, which implement the client algorithm from `services/live/README.md`.
- **Fixture fallback:** `packages/data/src/live/fallback.ts`. When the service hasn't answered within 3 s, or there is no `EventSource`, the client shows the 2026-10-22 scenario.
  - The fallback is labelled `source: "fixture"` and `stale: true`, and each row keeps its own provenance.
  - It covers the San Francisco and San Jose Diridon boards and the vehicles. Trips and other stations get `view: null`.
  - Alerts are targeted the way the service targets them: the station, a train on the board, that train's route, or the whole agency.
- **Tests:** `packages/data/test/live.test.ts` drives the client with a fake EventSource: snapshot, patches, freshness, trip position/status, vehicles, transient vs fatal errors, resume URL, backoff, patch without a base, first paint, fallback and its hand-back to live, alert targeting in the fallback, non-numeric alert trip ids, close, `fetchNow`.
- **Service reads the generated schedule:** `services/live` now reads `packages/data/generated/caltrain.json` (`internal/schedule/schedule.go`).
  - Station ids are now the package's slugs (`palo-alto`, `san-jose-diridon`), so station URLs changed.
  - GTFS parent ids (`palo_alto`) still resolve as stops.
  - The Dockerfile's `SCHEDULE` default is the generated file.
  - The testdata stand-in schedule, `cmd/schedule-json` and `internal/schedule/gtfs.go` are deleted.
- **Holiday trips:** a holiday trip (`M101`) prints as its regular train's number, as in `@caltrip/data`. The trip stream for that number shows whichever train runs soonest (`merge.pick`). Tests: `TestHolidayTwins`, `TestHolidayTwinTrip`.
- **Vehicles stream:** `GET /sse/vehicles` and `GET /now/vehicles` (`merge.VehiclesView`, `DiffVehicles`; patches keyed by train). Positions gained `service` and `direction` so the map can draw a train without the schedule. Tested in `TestPatchesReproduceSnapshots`, `TestRecordedFrame` and `TestVehiclesStream`.
- **Root scripts:** `pnpm live:dev` runs the service on :8787 with `ALLOWED_ORIGINS=http://localhost:4321,http://127.0.0.1:4321`, replaying testdata when `TRANSIT_511_API_KEY` isn't exported. `pnpm live:test` runs `go test -race ./...` plus a gofmt check.
- **Both sides agree on the scenario:** Diridon northbound at 17:57 on 2026-10-22 is 153, 527, 155. Go: `TestScenarioDiridonNorthbound`. TS: `Diridon northbound at the fixture time` in `live.test.ts`, which checks the schedule query and the client's fallback.
- **`record.sh`:** takes `OUT=` for another directory.

- **Evening replay:** `services/live/testdata/evening/` holds 12 real 511 polls from Thursday 2026-10-29, 5:50–6:01 PM PT. That cost 36 requests and every one returned 200.
  - Each poll has 20–22 trips, 14–16 vehicles and one real alert.
  - It is the default replay for `go run`, `pnpm live:dev` and the Docker image, labelled illustrative.
  - `TestEveningRecording` checks it, and `TestPatchesReproduceSnapshots` runs over both recordings.
- **Elevator alerts:** the recording showed that 511 names an elevator id (`SMT-01-NB`) as an accessibility alert's stop. Both the Go loader and `@caltrip/data/live`'s `toSnapshot` now map the schedule's `elevators` ids to their station. Before, the Go service called the alert agency-wide and the TS client dropped the station.
  - Test fixture: `packages/data/test/fixtures/511/servicealerts-2026-10-29-evening.pb`.

## Stubbed or deferred

- **No app wiring.** No screen uses the client yet; that is 3.2 (#42). The app needs a `PUBLIC_LIVE_URL` (or similar) for production; the default is `http://localhost:8787`.
- **No trip fallback.** The scenario has train 526 only from San Francisco to Palo Alto, and a trip view ending there would show the wrong terminus. Trips fall back to `view: null`; the app has the schedule at build time.
- **No Go on devboxes.** `pnpm live:dev` needs Go 1.25, which isn't in the devbox image (#64).

## Deviations from the spec

- **Fallback is a fixed moment, not a timer.** `docs/live-service.md` said the client "replays the fixture scenario on a timer" when the service is away. It shows the scenario's single moment instead, labelled fixture and stale: the scenario is one instant, and animating it would invent movement. The spec was edited to match.
- **Vehicle positions carry `service` and `direction`.** These go beyond `VehiclePosition` in `docs/data.md`. They are optional in the TS type, and the README documents them.

## Known bugs and rough edges

- **Stale doesn't follow the clock between events.** `stale` is the service's flag at the last event. If the service is up but stops sending (it sends `freshness` when `stale` flips, so this needs a hung process), the client can't tell. Heartbeats are SSE comments, which `EventSource` doesn't surface (#65).
- **Unknown topics.** `subscribe("M143")` follows train 143. Unknown station ids get a 404, which the client treats as unreachable: it shows the fallback and retries with backoff indefinitely (#65).

## Noticed outside scope

- **Devbox image lacks Go** (#64): `pnpm live:dev` and `pnpm live:test` can't run on a fresh devbox.
- **GTFS refresh (3.5, #45):** the Go tests now pin facts from the generated schedule, so a refresh PR may need test updates. I commented on #45 with the details.
