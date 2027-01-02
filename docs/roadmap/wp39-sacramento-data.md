# WP39 Sacramento's data: SacRT read into a region's files

Labels: `data`, `infra`. Branch: `thread/sacramento-data` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02). Issue: #305.

You are one thread making SacRT's light rail readable by the site: its two lines and 55 stations as a network file in the shape the Bay's has, its trips with times, a command that builds them and a weekly refresh. Nothing a rider sees changes. Read `CLAUDE.md` (Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › Sacramento's data, Constraints and Acceptance, [`docs/data.md`](../data.md) › Core, and `docs/handoff/generic-core.md` › Real feeds.

**Depends on:** nothing; start now. The owner accepted SacRT's licence on 2027-01-02 (`docs/roadmap.md` › Decisions in force), so its data may be committed and served. Its terms still bind you: no SacRT trademark with the data.

**Know before you start:**

- `pnpm --filter @caltrip/data system -- --system sacrt` reads the feed today, needs no key and writes nothing. It reports 104 stops, none grouped, because `stops.txt` has no `location_type` or `parent_station`.
- Measured on feed `January_2027` (valid 2027-01-03 to 2027-04-03): routes `507` Gold and `533` Blue; 693 trips; 18,979 stop times, none untimed; three calendars whose ids have a leading space; one holiday swap on 2027-01-18; no `frequencies.txt`; no fare files.
- With a trailing "(NB)", "(SB)", "(EB)" or "(WB)" removed the 104 stops are 55 names: 49 pairs 10 to 149 m apart, and 6 singles downtown where the two directions use different streets (7th & Capitol, 7th & I/County Center, 8th & Capitol, 8th & H, 8th & K, St Rose of Lima Park).
- The reader takes a line's stops and shape from direction 0's longest trip. Left alone, the downtown stations served one way only end up on no line.
- The 693 trips follow 10 timed patterns. Written out plainly they are 52 KB gzip; as patterns and start times about 2 KB.
- Headsigns are raw ("BLUE LINE TO CRC") and aren't shown.

## What to build

1. **Stations by name.** A source option that groups stops into a station when their names are equal once a trailing direction in brackets is removed and they lie within 250 m. Each station keeps its platforms, with the feed's ids, names and coordinates.
2. **Every station on its line.** For a source that asks for it, a line's stops and track come from both directions, so all 55 stations are on a line and both directions' track exists where they differ.
3. **Direction names from where trips end:** a direction is "to <last station>"; a trip's destination is its own last station.
4. **The registry knows which systems are built in each region.** `sacrt` becomes built for `sac`. `SYSTEMS`, `SystemId` and everything the Bay's pages and files read stay as they are; WP40 widens them.
5. **The `region` command:** `pnpm --filter @caltrip/data region -- --region sac` builds the region's network (the shape of `network.json`) and its trips with times, with provenance on each file (feed, version, dates, fetched at), under `packages/data/generated/`. Commit Sacramento's.
6. **The weekly refresh:** a workflow with a schedule and `workflow_dispatch` that runs the command and opens a pull request when the files changed, as `gtfs-refresh` does. No secret.
7. **Docs, `pnpm verify`.**

## Rules that hold

- `caltrain.json`, `network.json` and `network-timetables.json` are byte-identical, and the core's tests that pin Caltrain's output pass with their expectations untouched.
- Fares are `none`. `zone_id` is ignored. No fare is derived.
- Buses are never read.
- A test fixture cut from SacRT's feed is real rows, named as a cut of `January_2027`; nothing in it is made up.
- The timetable file, as the map will fetch it, is at most 60 KB gzip. Say its size in the PR.
- No key is needed for any command here. Don't read `apps/web/.env`.

## You own

- `packages/data/src/core/**` and its tests; `packages/data/scripts/region.mjs` (new) and the `region` script in `packages/data/package.json`
- `packages/data/generated/` (Sacramento's files only, new)
- `.github/workflows/` (one new workflow for the region refresh)
- `docs/data.md` › Core, `docs/handoff/sacramento-data.md`, your row in `docs/roadmap.md`

Not yours: `tools/map/**` and the Bay's builder, `apps/web/**`, `services/live/**`, the three Bay files under `packages/data/generated/`.

## Done when

- [ ] `pnpm verify` green.
- [ ] The `region` command for `sac` reports 2 lines, 55 stations (49 with two platforms, 6 with one), all 55 on a line, 693 trips, 3 calendars, fares `none`; unit tests pin each number on the fixture.
- [ ] `git diff --stat` shows no change to the Bay's three generated files.
- [ ] Each direction's name is "to" a station's name; no headsign text is in the output.
- [ ] The PR says what the owner runs after merging: the new workflow, once.
- [ ] `docs/data.md` says how a region's files are built and refreshed; the handoff lists every (call) you made.

PR titled "Data: Sacramento's light rail as a region's files".
