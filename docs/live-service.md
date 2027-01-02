# `services/live`: decisions

One Go binary polls 511 and BART, joins their feeds to the schedule and serves resumable SSE streams. **[`services/live/README.md`](../services/live/README.md) has the variables, routes, payloads, validation and layout.** This file has the rules and the reasons.

## Polling

- 511 allows 60 requests an hour per key. The service uses several **authorized** keys in plain round-robin, each held to its own limit by `PER_KEY_PER_HOUR`. Every request is identical across keys: no per-key headers, no randomizing, no bursts. To poll faster, ask 511 for more; never disguise traffic.
- **Exactly one instance in production.** A second poller would double the requests and break stream resume, which lives in memory.
- The full budget is 236 requests an hour with five keys: Caltrain's trip updates every 45 s, positions 60 s, alerts 5 min; 511's regional positions 60 s and trip updates 150 s. BART's own keyless feed, every 30 s, costs 511 nothing.
- The budget is 0.9 of what the *usable* keys allow and is re-fitted when a key retires, rests or returns. The regional feeds slow first and switch off past 10 minutes; only then do Caltrain's stretch. `QUOTA_PER_HOUR` can only lower it.
- A key refused 10 times in a row with 401 or 403 is retired until restart. A 429 rests it for ten minutes. With every key retired `/healthz` answers 503.
- A new view must cost 511 nothing: build it from copies already held.

## Freshness

- Staleness is per feed: 90 s past the next poll, the last poll rejected, or not arrived yet. A bad feed is dropped and the last good copy kept, marked stale.
- Station and trip views follow trip updates; the alerts inside them carry their own `alertsAsOf` and `alertsStale`, since they can be hours older. Read each network row's own `stale`, not the header's: the header follows the regional feed, which the budget may switch off.
- Heartbeats every 15 s, inside Fly's 60 s idle timeout. The client reopens after 45 s of silence and stops on `not-found`.

## What a value may claim

- **Without a key it replays** recorded 511 data, as `provenance: "illustrative"`, `source: "replay"`. A built site accepts only `source: "511"`.
- **Delays compare like with like.** Where no dwell is published, 511's predicted *arrival* is compared with the timetable; comparing its departure would show every on-time train as +1.
- **A position that contradicts 511's own stop times isn't served as a fix.** More than 500 m from the stop in question, with 2 minutes' grace, the train is placed from the stop times instead (`estimated: "stop-times"`). Only current stop times can overrule a fix: not stale, not over 90 s older than it.
- `between: [a, a]` means at `a`.
- **Nothing is guessed for a silent system.** BART, VTA and Muni have no timetable here, so their trains and times are absent. Ferries and regional rail fall back to timetabled **departures**, labelled `timetable`, never to trains. A vehicle more than 400 m from its line is counted (`unplaced`), never drawn.
- **No track.** GTFS-RT carries none, so no payload has one.
- **Holidays:** 511 names a holiday trip by its regular id, so its real-time goes to the run nearest now among that trip and its same-number twins. Ferries' and regional rail's timetables read a holiday as its weekday.
- BART's feed uses its own platform ids and no route; the network file carries those ids, and a trip's line is the one whose stops hold its stations in order.

## How each Caltrain train has run

`GET /history/trains`, for the map's train card. Rules:

- Lateness is at the train's last stop, from 511's **last prediction made before the time it predicted**. **On time is under six minutes late**, Caltrain's own definition ([`facts.md`](facts.md)).
- `CANCELED`, or a last stop marked `SKIPPED`, counts as cancelled. A train 511 never named that day isn't recorded: the timetable is not an observation. Nothing is backfilled.
- Kept in a private R2 bucket (`caltrip-history`), one object per service day, with the Fly secrets `R2_ACCOUNT_ID`, `R2_HISTORY_BUCKET`, `R2_HISTORY_ACCESS_KEY_ID` and `R2_HISTORY_SECRET_ACCESS_KEY`. Without all four it is in memory only, lost on restart, and `/healthz` says so.
- It never writes a day it hasn't read. A hanging store holds only the writer. Errors never carry the account, a key, a signature or R2's error body.

Once the four secrets are set, check that `/healthz` › `history` says `kept: true`, that today's object is in the bucket within 5 minutes of a train running, and that `/history/trains` has trains after a day.

## Reminders

Web Push for Now's Remind me (`internal/reminders`, `internal/webpush`; brief: [`roadmap/remind-me.md`](roadmap/remind-me.md); routes, codes and limits: README › Reminders).

- A reminder names its own operator, trip, stop, scheduled departure and lead (1 to 120 minutes). Operators sit behind a registry with only `caltrain` in it. A time the timetable doesn't have is refused, and so is a train the live copy says is cancelled.
- The sender runs every 15 s on the state the poller last merged: **it adds no 511 request.** The departure is 511's expected time when trip updates are current, else the timetable's, and the message says which. A train cancelled or skipping the stop after its reminder was set is told once, from an hour ahead. A delay that grows after the message isn't followed up.
- **The VAPID key pair is permanent**: a new pair ends every subscription. The owner sets it once with `services/live/scripts/set-push-secrets.sh` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`; `VAPID_SUBJECT` is in `fly.toml`). Without it production answers 503 `push-off`. The page fetches the key from `/push/key`, so no site build holds it.
- RFC 8291 and 8292 are written on the standard library and checked against the RFC's own example. The service posts only to the browsers' push services.
- Stored: the push endpoint, its two keys, operator, trip, stop, time, lead and when it was set, in `push/reminders.json` in history's bucket. Each goes when sent, removed, 15 minutes after its departure, or when its subscription answers 404 or 410. No account or address is kept: limits count a salted hash of the address in memory. Without the `R2_*` secrets, or in a replay, reminders are in memory only.
- Limits: 4 pending for a subscription; 10 writes a minute, 60 pending and 200 a day from one address (riders share addresses); 5,000 pending or 3 MB in all; at most 7 days ahead.

## Traffic

TomTom's flow tiles, reduced to one GeoJSON file at `/traffic` (README › Traffic). The key stays on the server.

- **Don't set `TOMTOM_API_KEY` on the public `caltrip-live` until the owner settles TomTom's clause 11.4**, which permits no caching "for the purpose of scaling results to serve multiple clients or users". Clauses 11.6.1 and 11.6.7 point the same way. It takes TomTom's written permission, or a private instance. Clause 12 (an end-user licence for riders) and 2.1/2.2 (evaluation use) belong to the same question. The owner had it built on #179 for internal evaluation.
- **Never combine TomTom's data with OpenStreetMap's** (clauses 3.1.5 and 20.2.3: it must not fall under a copyleft licence such as ODbL). The traffic file stays its own layer: never written into the OSM tiles, never snapped to OSM roads.
- The allowance is unconfirmed. `TRAFFIC_TILES_PER_DAY` starts at 13,000; if the account allows less, lower it and lengthen `TRAFFIC_EVERY` to fit 90% of the allowance. If that passes 15 minutes, don't switch it on.
- It needs a Traffic API key; an Orbis-only key gets 403.

## Measured

Two recordings of every feed (Wed 2026-11-25, 11:17 PM; Fri 2026-11-27, 2:14 PM), behind the constants in the code:

| finding | so |
| --- | --- |
| regional trip updates 0.55 MB at night, 2.21 MB by day; a decode costs about 12.5 times the body | 6 MB limit for regional feeds, 4 MB for others, 256 MB Machine with `GOMEMLIMIT` 200 MiB |
| VTA, Muni, regional rail and ferries publish positions; BART publishes only stop times | `SYSTEM_POSITIONS`: BART `estimated`, the rest `reported` |
| Caltrain in the regional feed is never ahead of its own feed, up to 29 s behind | Caltrain keeps its own three calls |
| ferries by day: 6 trips with positions, 14 with predictions | zero positions isn't zero running |
| BART's platform ids match only through `stops.txt` `stop_code` | the crosswalk in the network build |

[BART's developer licence](https://www.bart.gov/schedules/developers/developer-license-agreement) (read 2026-11-26) allows deriving from its data and asks for no attribution. Its trademarks may not be used with it. It can be revoked; BART's row then reads as silent.

## SacRT's feeds

Whether SacRT's GTFS-Realtime feeds (`bustime.sacrt.com/gtfsrt/vehicles`, `/trips`, `/alerts`; no key) carry light rail isn't settled, and the service doesn't read them. The owner rules on [#314](https://github.com/pronei/caltrip/issues/314) from two weekday hours recorded by the `record-sacrt` workflow.

- Read once on Saturday 2027-01-02 at 04:39 Pacific: 4 vehicles, none on a trip; no trip updates; no alerts.
- SacRT's [Track My Ride](https://www.sacrt.com/track-my-ride) page, read the same day: "At this time, there is no live tracking for light rail."
- SacRT states no polling rate. The recording reads each feed once a minute.
- A trip counts as light rail by its route (`507` Gold, `533` Blue), or by its trip id in the GTFS zip recorded with it. A vehicle with no trip counts as not there.

## Production (Fly.io)

One Machine, `caltrip-live`, in `sjc` ([ADR 0001](adr/0001-live-hosting.md)). `.github/workflows/deploy-live.yml` deploys on pushes to `main` that touch the service or the schedule, with `--ha=false`, then checks there is one Machine and runs `scripts/sse-smoke.sh`. `auto_stop_machines = "off"`. `REQUIRE_511_KEY=1`: without a key it exits rather than replay. Leave `QUOTA_PER_HOUR` unset. The web build reads `PUBLIC_LIVE_URL`; unset, pages show the published schedule only.
