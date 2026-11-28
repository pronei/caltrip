# Measurement — live for every system (WP16, #175)

The open checks the map rework left to this package (spec › Open checks), from one recording of every feed the service reads, at the same instants.

**The recording:** Wednesday 2026-11-25, 11:17–11:27 PM Pacific (2026-11-26 07:17–07:27 UTC). 8 polls, 75 s apart, by the `record-feeds` workflow (run 45774222898). 33 requests to 511, round-robin over the service's five authorized keys (6 or 7 each, beside the ~30 an hour the service spends on each; every request HTTP 200), and 8 to BART's own feed (no key). Trimmed to the systems drawn, it was `services/live/testdata/bay/` (876 KB) until WP21. It is late evening: fewer trains than by day, no ferries running, and regional rail trains at their far ends. The daytime recording that replaced it as the replay is [below](#the-daytime-recording-wp21).

## What `feedstat measure` reported

### Regional responses (untrimmed)

| Feed | Bytes min | median | max | Entities min | median | max |
| --- | --- | --- | --- | --- | --- | --- |
| regional-tripupdates | 510807 | 540374 | 553456 | 744 | 783 | 803 |
| regional-vehiclepositions | 72426 | 74824 | 76098 | 954 | 984 | 998 |

### Trips per system (most in one poll)

| System | Trips with positions | Trips with predictions |
| --- | --- | --- |
| caltrain | 6 | 6 |
| bart | 0 | 41 |
| vta | 11 | 17 |
| muni | 37 | 85 |
| ferry | 0 | 0 |
| rail | 2 | 1 |

BART's own feed: at most 48 trips with predictions in one poll.

### Ids the network file knows (regional feed, every poll)

| System | Entities of its operators on a drawn line | Stop ids found, on drawn lines |
| --- | --- | --- |
| caltrain | 100.0% (96 of 96) | 100.0% (680 of 680) |
| bart | 100.0% (320 of 320) | 100.0% (4050 of 4050) |
| vta | 19.3% (214 of 1106) | 99.4% (1605 of 1615) |
| muni | 21.3% (917 of 4299) | 100.0% (10243 of 10243) |
| ferry | – | – |
| rail | 100.0% (24 of 24) | 100.0% (96 of 96) |

The first column counts buses and other routes the map doesn't draw against the operator; only the stop share says whether the file's ids are right.

### BART's own feed: stop ids found

| Matched | Share |
| --- | --- |
| as written or BA:+id | 0.0% (0 of 4112) |
| id before its first - or _ | 0.0% (0 of 4112) |
| through BART's stop_code | 100.0% (4112 of 4112) |

### Caltrain in the regional feed against its own

Regional timestamp minus Caltrain's own, per train and poll (trip updates and positions): 96 pairs, median 0 s, min -29 s, max 0 s.

## What it decides

| Check | Finding | Decision |
| --- | --- | --- |
| Regional response size | Trip updates 511–553 KB (744–803 entities), positions 72–76 KB (954–998). A decode of the largest is about 6.9 MB of heap (`BenchmarkRegionalDecode`). | Well inside the regional response limit (6 MB, over 10 times the largest) and the 120 MB benchmark line: the Fly Machine stays at 256 MB (`GOMEMLIMIT` 200 MiB). No cost change. |
| Caltrain's freshness in the regional feed | Regional minus Caltrain's own, 96 pairs: median 0 s, never ahead, up to 29 s behind. | Recorded only. Caltrain keeps its own three calls; nothing is gained by reading it from the regional feed. |
| Who publishes positions or predictions | Caltrain both; BART predictions only in the regional feed (41 trips), and its own feed has 48; VTA light rail positions (11) and predictions (17); Muni Metro positions (37) and predictions (85); regional rail positions (2) and predictions (1); ferries nothing at this hour. | `SYSTEM_POSITIONS` defaults: `vta=reported, muni=reported, bart=estimated` (from BART's own feed), `rail=reported`, `ferry=none`. Ferries list timetabled departures, labelled so. The daytime recording should re-check ferries. **Superseded by WP21: `ferry=reported`** (below). |
| Ids the network file knows | Stop ids on drawn lines: Caltrain, BART, Muni and rail 100%; VTA 99.4% (10 of 1,615 are yard or non-public stops the file leaves out, by design). Route shares count buses against the operator, so they say nothing about the file. | No bug in M1's ids. |
| BART's own feed | Its platform ids (`W40-3`) match 0% as written or as `BA:` + id; through BART's `stops.txt` `stop_code` (`internal/netdata/bart-stops.csv`) 100% (4,112 of 4,112). BART's feed has no `route_id`. | The crosswalk ships in the service; #189 moves BART's ids into `network.json`. A trip's line is the one whose stops hold its stations. |
| Placing, in replay | Every poll places Caltrain 6, BART 46, VTA 11 and Muni 35 trains; 2 Muni N trains laying over near 4th & King lie about 470 m from the N's drawn line and 1 ACE train (at Stockton) beyond its line are left out and counted (`unplaced`). | `OffLineMax` stays 400 m: a train left out is counted, never drawn on the wrong line. |

## The daytime recording (WP21)

**The recording:** Friday 2026-11-27, 2:14–2:23 PM Pacific (22:14–22:23 UTC), 8 polls by the `record-feeds` workflow (run 46075338589), the same 33 requests to 511 and 8 to BART. The day after Thanksgiving: Caltrain ran its holiday-modified timetable (calendar `81964`). Its first 6 polls, trimmed, are `services/live/testdata/bay/` now (1.3 MB, under the 1.5 MB the replay is held to; the last two were dropped). `pnpm live:dev`, `go run ./cmd/live` and the container replay it.

| System | Trips with positions | Trips with predictions | Night (above) |
| --- | --- | --- | --- |
| caltrain | 7 | 12 | 6 / 6 |
| bart | 0 | 74 (84 in its own feed) | 0 / 41 (48) |
| vta | 28 | 58 | 11 / 17 |
| muni | 65 | 188 | 37 / 85 |
| ferry | 6 | 14 | 0 / 0 |
| rail | 6 | 6 | 2 / 1 |

| Check | Finding | Decision |
| --- | --- | --- |
| Ferries | Up to 6 ferry trips with positions and 14 with predictions in one poll; every ferry route and stop id (154 and 223) is in the network file. The night's zeros were the hour. | `SYSTEM_POSITIONS` default `ferry=reported` (`internal/netview/types.go` › `DefaultPositions`). The map's Ferries switch stays off at first. Outside commute hours the row honestly says "No live data right now". |
| Regional response size by day | Trip updates 2.19–2.21 MB (3,697–3,733 entities), positions 166–169 KB, four times the night's. | Still inside the 6 MB response limit, nearly 3 times over. No change. |
| Placing, in replay | BART 46, VTA 27, Muni 63, ferries 5, regional rail 4 per poll. **Caltrain 0**: Caltrain's own feed has 7 trains with positions in every poll, but on the holiday-modified day the merge places none of them (#208). | Recorded, not fixed here (`internal/merge`). Until #208, a devbox's replay draws Caltrain from the timetable, labelled so. `TestNetworkTopicPublished` requires every other system's vehicles and Caltrain's row. A recording on an ordinary weekday would give the replay Caltrain too. |
| Regional rail stop ids | 80.5% (355 of 441) found on drawn lines; 86 are not in the network file. | WP22 (#203) looks into them (probably ACE and Capitol Corridor stops outside the map's box). |

## BART's developer licence

[BART's Developer License Agreement](https://www.bart.gov/schedules/developers/developer-license-agreement), read 2026-11-26, grants "non-exclusive, limited and revocable rights to use, reproduce, and redistribute BART Data". It asks for no attribution and says nothing against deriving from the data, so estimated positions and times may be shown. Its one restriction: "BART trademarks and copyrighted materials, including any confusingly similar variants, may not be used in association with Data". The site names BART in plain words only, never a logo or wordmark (CLAUDE.md already forbids agency logos); the owner confirmed that is fine. BART may change or revoke the agreement, or stop the data, at any time; the service then shows BART's row as silent.
