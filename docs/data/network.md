# The network file and the Lines diagram

Built by `tools/map/build-network.mjs` (rules in `tools/map/lib/network.mjs`; running it, the weekly workflow and its checks in `tools/map/README.md` › Network). Types and `lineById`, `interchangesOf` in `packages/data/src/network/`. Files in `packages/data/generated/`: `network.json` (≤ 150 KB gzip) and `network-timetables.json` (≤ 60 KB).

## Network

- **Systems:** `caltrain`, `bart`, `vta` (light rail, without `Event-*` services), `muni` (J K L M N T), `ferry` (`SB`, `GF`), `rail` (ACE, Capitol Corridor). Never buses. Ferries and rail are off by default (`SYSTEM_DEFAULT_ON`).
- **Everything outside the Bay box is dropped:** lon −123.1…−121.2, lat 36.9…38.3.
- The regional feed has no version, so `about.version` is the zip's SHA-256 fingerprint.
- Caltrain's line and stations come from `corridor.json` and `generated/caltrain.json`.

### Lines

`id` is `<system>:<slug of the short name>` (`bart:red`; Caltrain's is `caltrain`). BART has one line per `route_color`, because it publishes a route per direction. `color` is the route's own, empty where none is published (Capitol Corridor). `shape` is the longest among weekday direction-0 trips, simplified to 15 m. `stops` are that one trip's, in order, with `alongM` never decreasing; stops where nobody may board or alight are left out.

### Stations

- **Which stops are one station:** the same folded name within 250 m; or passed in opposite directions within 60 m, or within 150 m when both name the same streets (a stop's two platforms).
- Ids come from the parent's `stop_id` or the group's first, never from row order. `stopIds` holds every platform as the feed writes it, and for BART its own platform ids too (from BART's keyless GTFS; a failed download fails the build).
- Names drop a direction and Muni's "Metro " prefix, and otherwise are the feed's.
- A stop only the other direction calls at is on no line's list: 12 of Muni's 124.

### Rank

Every station has one, from the data, never by hand. The map shows stations by it.

- **0:** a place to change between systems, a line's first or last stop, or where two of its system's lines part.
- **1:** a Caltrain Express stop; for others, a station on two or more lines, or in its system's busiest third by weekday trips (ties share a place).
- **2:** the rest.

### Interchanges and timetables

- A Caltrain station changes to a system with a station within 450 m, then `tools/map/interchanges.json` adds or removes (empty now).
- Timetables hold every ferry and regional-rail trip on a weekday, Saturday and Sunday. BART, VTA and Muni get none.

## Diagram

`packages/data/diagram/layout.json` (`@caltrip/data/diagram`) is the hand-kept layout behind `/map/lines/`, on a 170 × 180 grid. Server-only.

| key | holds |
| --- | --- |
| `stations` | every station a line stops at: `at` cell, `name` side, optional `wrap` (characters per line of its name, 16 otherwise) |
| `omitted` | every station no line stops at, each with its reason |
| `joins` | different-system stations under 250 m apart, drawn as one mark |
| `ties` | pairs further apart, drawn as two marks with a link |
| `lines` | each line's `path`: its stops in the network's exact order, with bend cells between |
| `bundles` | shared corridors: `lines` left to right looking along `path` |
| `water` | rings of cells for the Bay |

- Left-to-right order survives a turn, so keep it where lines pass from one bundle to the next. A bundle's lanes are centred on its path, except where its lines come straight on from a wider bundle: they keep their lanes.
- `checkLayout` (`diagram/check.mjs`, in `pnpm check`) fails, naming each id, on: a missing or unknown station or line; a wrong `omitted`; a run not at 0, 45 or 90°; two marks in one cell; a stroke through a station it doesn't stop at; stops out of the network's order; a bundle segment not on all its lines; a join or tie that isn't a mutual-nearest connection.
- **When the weekly refresh adds or moves a station the check fails and the PR opens as a draft.** Edit the layout by hand, on a branch of your own (the workflow rewrites its own): `tools/map/README.md` › When the weekly refresh fails on the diagram layout.
