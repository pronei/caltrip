# Handoff — `sacramento-stations` thread (WP41, #307)

## Shipped
- `/sac/stations/`: SacRT's 2 lines and 55 stations, from the Bay's own screen (`components/StationsPage.astro`, `lib/stationsList.ts`, `islands/StationSearchIsland.tsx`).
- `/sac/stations/?station=<id>`: the pane with scheduled departures each way (`stations/PaneSchedule.tsx`), for any system with a published timetable here.
- `/sac/schedule/<system>-<station>.json` (54 files, 1.3 KB gzip at most; the limit was 15) and `/sac/stations/pane/sacrt/<station>.json`.
- `stations/scheduled.ts`: what leaves next at a moment, which kind of day it is, whether the schedule covers it. WP42's whole-day times and WP45's map card can use it as it is.
- Spec: `docs/screens/stations.md` › In a region under its own address. Tests: `e2e/stations-region.spec.ts`, `stations/scheduled.test.ts`.

## Pictures
At Thursday, January 7, 2027, 5:57 PM.

| | 390 | 1440 |
| --- | --- | --- |
| the list | [light](sacramento-stations/sac-stations-390-light.png), [dark](sacramento-stations/sac-stations-390-dark.png) | [light](sacramento-stations/sac-stations-1440-light.png), [dark](sacramento-stations/sac-stations-1440-dark.png) |
| 16th Street, on both lines | [light](sacramento-stations/pane-16th-street-station-390-light.png), [dark](sacramento-stations/pane-16th-street-station-390-dark.png) | [light](sacramento-stations/pane-16th-street-station-1440-light.png), [dark](sacramento-stations/pane-16th-street-station-1440-dark.png) |
| 8th & K, one platform | [light](sacramento-stations/pane-8th-k-station-390-light.png), [dark](sacramento-stations/pane-8th-k-station-390-dark.png) | |

## Deviations from the spec
- **"The sources page names SacRT's GTFS."** The site has no sources page: a screen's sources are in its live label's card, and Sacramento has no live label. The feed, its version and its dates are in the small print under the list, and the pane gives its dates over the times.
- **No card of line switches** in Sacramento: it hangs from a system's chip, and one system has no chips.
- **The file's name carries its system** (`sacrt-16th-street-station.json`), so a region with two systems can't have two stations in one file.

## Rough edges
- In a feed with no such day that browser test skips itself; the unit tests keep a copy of January's calendars.
- SacRT's fare page (`https://www.sacrt.com/fares/`) answered 200 on 2027-01-02. Nothing checks it again.
