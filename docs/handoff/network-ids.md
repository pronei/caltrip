# Handoff — `data/network-ids` (#189 and #225)

Two fixes to the network build, shipped as one package. #189: BART's own platform ids in `network.json`, so the live service stops carrying a crosswalk. #225: a stop's two platforms are one station, so Muni's duplicate marks go and the page's "twin" workaround (#244) goes with them.

## Shipped

- **#189, `tools/map/build-network.mjs`, `lib/gtfs.mjs` › `bartFeed`, `lib/network.mjs` › `bartPlatformIds`.** The build downloads BART's own GTFS (public, no key, about 1 MB, cached per day beside the regional zip; `--gtfs-bart=<zip>`) and adds each platform's `stop_id` (`W40-3`, the airport's `H40`) to its station's `stopIds` through `stop_code`, which is the regional id. A failed download fails the build; there is no silent fallback. `check-assets.mjs` fails a BART station with none of BART's own ids. 50 of 50 have one.
- **#189, `services/live`.** `internal/netdata/bart-stops.csv`, its embed and `bartCode` fallback in `StationByStop` and `StationIn`, `feedstat`'s `bart-stops` command and `--bart-stops` flag, and the `record-feeds.yml` step that passed it are deleted. The netdata fixture lists BART's own ids; `go test ./...` passes.
- **#225, `lib/network.mjs` › `stationsOf`.** Stops of one system are one station when they share a name within 250 m (as before), or when trips pass them in opposite directions (direction 0 past one, 1 past the other) within 60 m, or within 150 m when both name the same streets in either order. Single linkage in id order, so row order never matters. A station's name drops "/Downtown", "/Outbound", " Outbound", " Northbound" and the like, and Muni's "Metro ". `check-assets.mjs` fails a system with two stations under 60 m apart.
- **#225, the page.** `PageStation.twin`, `TWIN_METRES` and the three places that skipped a twin (`network.ts`, `soloStops.ts`, `server.ts`) are gone, with their tests and the e2e spec's twin bookkeeping. What stays: a station no line's stop list names is put on the lines within 60 m of it (12 of Muni's stations).
- **Tests.** `build-network.test.mjs`: BART's ids join the regional ones (parents, entrances and codeless rows add nothing); a tiny Muni feed with Van Ness-style platforms, a pair named nothing alike, a pair on one junction named both ways round, and neighbours that stay two. `soloStops.test.ts`: no two stations of a system within 60 m; Castro, Van Ness and Church & Duboce are one station each; Judah 15th and 16th stay two.

## What the data did

Built from the regional feed of 8 Dec (`sha256:ac94ec39aada`, one 511 request; BART's own GTFS, none). Everything but Muni is byte-for-byte the same stations; lines are the same shapes.

| | Before #225 | After |
| --- | --- | --- |
| Muni stations | 145 | 124 (21 pairs merged) |
| Muni stations on no line's stop list | 31 | 12 |
| Muni rank 0/1/2 | 25/36/84 | 23/34/67 |
| Closest two Muni stations | 4 m | 68 m |
| `/map/network.json`, bytes | 85,153 | 81,743 |
| `/map/network.json`, gzip (zlib 9) | 21,260 | 20,545 (−715, −3.4%) |
| Stations in `network.json` | 318 | 297 |

The "before" `/map/network.json` is `main`'s code on this feed; it is the same size on last week's feed. The twin field (26 stations) and the 21 stations account for the whole drop. The budget is 150 KB gzip. `network.json` itself is 23.2 KB gzip.

The old page rule would now be wrong: it finds 7 "twins" in the new data, and every one is a neighbouring stop (Judah St & 15th Ave beside & 16th Ave, 75 m), not a platform.

## Stubbed or deferred

- `apps/web/public/map/connections/` and `connections.json` are not rebuilt: they are still last week's feed. `network.json`, its timetables and `stops.json` are this week's. The Monday `network-refresh` brings them together.
- `network-summary.mjs` doesn't say how many stations merged; the PR's table does.

## Deviations from the brief

- The issue's second option for #225 (opposite-direction stops) is the main rule; the name rule it listed first is only the name clean-up. The direction test doesn't require the same route: Church St & Duboce Ave (J) and Duboce Ave & Church St (N) are two routes' platforms of one junction.
- `apps/web/e2e/fixtures/network.json` named nine Muni stations that no longer exist (12 mentions in vehicles' `prev` and `next`). Each is now the station that absorbed it, found through `stopIds`. The vehicles' metres and times are as recorded.
- `docs/data.md`, `docs/map.md`, `docs/live-service.md`, `services/live/README.md` and `tools/map/README.md` are edited to match.

## Known bugs and rough edges

- 12 Muni stations are on no line's stop list because a line's stops come from one direction's trip, and the stop is only called at the other way (Church St & 29th St, Taraval St & 17th Ave, Wawona/46th Ave /Sf Zoo). They are real stops, not twins. Listing a line's stops from both directions' trips would fix it and changes every line's stops: its own piece of work. The page puts each on the lines within 60 m of it; two have no line near.
- The Muni stations the rule leaves two marks for 68–114 m apart (Church St & 29th St and & Day St; Judah St & 22nd Ave and & 23rd Ave) are neighbouring stops, as far as the feed shows.
- BART's Oakland Airport station is named "Oak" (the feed's parent is "OAK", and the builder title-cases an all-capitals name). Not touched here.
- A Muni station merged with a subway platform's surface stop (Church Station with Church St & Market St, 41 m) is called by the subway name.

## Noticed outside scope

- `docs/handoff/muni-refine.md` describes the twin rule that this package removes; it stays as written, as history.
