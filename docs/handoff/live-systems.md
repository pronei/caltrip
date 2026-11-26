# Handoff — `live-systems` thread (WP16, Map M2, #175)

The live service now knows every system the map draws. It reads 511's regional feed (every operator in one request) and BART's own keyless stop-time feed, and it serves two new views, `network` and `connections/<station>`. Caltrain's `station`, `trip`, `vehicles` and `alerts` payloads are unchanged (`services/live/internal/merge/types.go` is untouched). No screen reads the new views yet: M3 (WP17) and M4 build on them. The measurement this package started with is in [`live-systems-measurement.md`](live-systems-measurement.md).

## Shipped

- **Feeds** (`services/live/internal/feed/`): three new kinds beside Caltrain's three: `regional-tripupdates` and `regional-vehiclepositions` (`agency=RG`), and `bart-tripupdates` (`feed.Open`, no key). `feed.Mux` routes each kind to its source. Every response is read through its kind's limit (`Kind.MaxBody`: 4 MB, 6 MB for the regional feeds; decoding costs about 12.5 times the body) and refused past it. `feed.Keep` trims a message to the routes drawn, and the poller trims each regional copy as it is accepted. Validation for the new kinds checks the header, the sort of entity, and positions inside the Bay box.
- **The network file in Go** (`internal/netdata/`): lines by route, stations by any feed's stop id, interchanges, a point along a line, and the ferry and regional-rail timetables (`Next`, which reads yesterday's, today's and tomorrow's service days). BART's own platform ids (`W40-3`) reach the network's stations through `bart-stops.csv`, BART's `stops.txt` `stop_id` → `stop_code` (the regional id), until #189 puts BART's ids in `network.json` itself. Regenerate it with `go run ./cmd/feedstat bart-stops stops.txt --version <v> > internal/netdata/bart-stops.csv`.
- **Placing** (`internal/place/`): `Along` (a position projected onto its line; where a shape doubles back, the pass nearer the train's last place wins), `Between` (by the share of time gone between two expected stop times), `Approach` (a trip first seen mid-run, short of its next stop at the next segment's pace, never past the stop before), and `Memory` (each trip's last expected time at a stop until the stop drops off its list).
- **The views** (`internal/netview/`): `Network` and `Connections`, and `DiffNetwork`/`DiffConnections`. The JSON is in `services/live/README.md` › Payloads and mirrored in `packages/data/src/live/views.ts`.
- **Serving** (`internal/server/`): topics `network` and `connections/<station>`, routes `/sse` and `/now` for each, 404 "network data not loaded" without the file. Without the network file the service also polls only Caltrain's feeds.
- **The budget** (#153, #154, #159): defaults cost 236 requests an hour. The quota is ⌊0.9 × usable keys × 60⌋, and `FitQuota` keeps Caltrain's pace, slows the regional feeds, switches them off past 10 min, and only then stretches Caltrain's. The intervals are re-fitted whenever the usable key count changes (`KeyPool.OnChange` → `Poller.Refit`). A 429 rests a key for 10 min. With every key retired, `/healthz` answers 503 `down`. `rateLimitRemaining`, its gauge, `HTTP.RateLimitRemaining` and `Poller.SetRateLimitRemaining` are gone. The table for 5–1 keys is in the README.
- **Caltrain fixes** (`internal/merge/merge.go`): #155, stop times that are stale, rejected, or more than 90 s older than a fix can't contradict it. #156, an estimate before the first stop or after the last is `between: [a, a]`, fraction 0. Today's map already reads `[a, a]` as "at a" (`apps/web/src/map/describe.ts`, `timetable.ts`), so no web change was needed for it.
- **Measuring** (`cmd/feedstat/`): `measure`, `trim` and `bart-stops`. `scripts/record.sh` with `FEEDS=all` records every feed at the same instants (4 × N + 1 requests). `.github/workflows/record-feeds.yml` runs it by hand (`workflow_dispatch` only; the temporary push trigger used for the one recording is gone).
- **Replay** (`testdata/bay/`): the recording, trimmed to the systems drawn. It is the default replay (`pnpm live:dev`, and `/data/recorded` in the image).
- **Browser client** (`packages/data/src/live/`): types, topics `"network"` and `"connections:<station>"`, normalisers, patches, `subscribe` overloads, and a fallback (the scenario's Caltrain trains on the line, every other system silent; the literals it needs from `network.json` are checked against it by `test/live-network.test.ts`).
- **#161:** `positionsNote(positions, source, everySeconds?)` and `reportInterval(everySeconds)` in `apps/web/src/lib/positions.ts` say the interval in words. `REPORT_INTERVAL` is gone. The docs give today's intervals.
- **Memory:** `GOMEMLIMIT = "200MiB"` in `fly.toml`. `BenchmarkRegionalDecode` (`internal/feed/bench_test.go`) decodes a response the size of the largest untrimmed regional one measured (553 KB): about 6.9 MB of heap, so the Machine stays at 256 MB.

## Stubbed or deferred

- **A daytime recording.** `testdata/bay` is late evening (fewer trains, no ferries). A weekday-daytime recording is planned for Friday 2026-11-27 to replace it and re-check ferries.

- **For M3:** the network view's top-level header follows the regional positions feed, which the budget switches off with three keys or fewer; then it reads `stale` while Caltrain and BART are live. Read each row's `stale`, not the top-level one. Pass `network.everySeconds` (Caltrain's positions interval) to `positionsNote`.
- **BART trips not yet running aren't drawn.** BART lists trips up to 90 minutes ahead; one with no stop left behind is placed only inside the segment before its next stop, so a trip that hasn't started (or whose direction can't be told) is absent until it has.
- **Nobody reads `network` or `connections` yet.** M3 (#176) draws the map from `network` and the Area sheet from `connections`; M3 passes `network.everySeconds` to `positionsNote`.
- **Holidays read as their weekday** in `Timetables.Next` (ferries and regional rail): the timetables file has weekday, Saturday and Sunday trips only. It would need service dates from the network refresh.
- **The `vehicles` stream stays** until the deployed site no longer reads it (spec › Data: live).
- **Caltrain's own calls stay.** The measurement records how fresh Caltrain's entries in the regional feed are. A later change may drop the CT calls if that holds up over more than one recording.

## Deviations from the spec

- **BART's ids.** The plan matched BART's feed by `"BA:" + id`. BART's feed uses its own platform ids, which the network file doesn't have (0% matched that way), so a crosswalk from BART's `stops.txt` does it (100% of the recording's stop ids). BART's feed names no route either, so a trip's line is the one whose stops hold its stations in order. That choice sticks for the trip.
- **`ConnectionDeparture.provenance`** sits beside `source`, so a replayed departure says it is illustrative.
- **Estimated vehicles are placed as of their feed's time** (`asOf` = the feed's), not re-placed on every 15 s refresh. A client moves them on toward `next`, as the spec says it moves every train between reports.
- **`/healthz` is `down` only when every key is retired.** Keys resting after a 429 come back on their own within ten minutes, so the service reports them as `degraded`.
- **`QUOTA_PER_HOUR` can only lower the budget** under 0.9 of the usable keys.
- **Regional rail is `reported`**, not `none` as the plan's example had it: the recording found ACE and Capitol Corridor positions in the regional feed. Ferries stay `none` until a daytime recording shows them.
- **The recording goes round the keys.** The service already spends about 30 an hour on each key, so 33 requests on one would pass its 60. `record.sh` with `FEEDS=all` uses the keys in `TRANSIT_511_API_KEYS` in plain round-robin and refuses fewer than two. The owner added that name as an Actions secret for it.

## Known bugs and rough edges

- **A BART trip with a single upcoming stop on shared track** gets the first line in the file whose stops hold it (for example Red rather than Yellow between Daly City and Millbrae). The line is chosen once, from the trip's full list, so this only happens to a trip first seen at its last stop or two.
- **The replay's `requestsPerHour`** in `/healthz` is what the replay intervals would cost 511 (every feed every 15 s), not anything spent. This is unchanged from before.

## Noticed outside scope

- `apps/web/src/islands/NowDeskIsland.tsx:155` still says "511 reports positions about every minute" in its static no-data text, which isn't true with one or two keys (#161). Those are the islands' paths, so it's #191; the helper it can use is `reportInterval` in `apps/web/src/lib/positions.ts`.
