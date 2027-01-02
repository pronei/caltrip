# Handoff — `sacramento-station-pages` thread (WP42, #308)

## Shipped
- `components/StationPage.astro`: the station page, for every region. `pages/stations/[id].astro` and `pages/[region]/stations/[id].astro` only list their stations.
- `components/ScheduledStation.astro`, `StationLines.astro` and `islands/StationScheduleIsland.tsx`: the parts for a system with a published timetable alone. Sacramento's 55 stations have pages.
- `stations/Scheduled.tsx`: the next departures, now shared by the pane and the page.
- `lib/stationsList.ts › stationHref` sends a station of any system with a timetable to its page; the pane links to it ("The whole day").
- Spec: `docs/screens/stations.md` › A station. Tests: `e2e/station-page-region.spec.ts`.

## Pictures
At Thursday, January 7, 2027, 5:57 PM.

| | 390 | 1440 |
| --- | --- | --- |
| 16th Street, two lines, two platforms | [light](sacramento-station-pages/16th-street-station-390-light.png), [dark](sacramento-station-pages/16th-street-station-390-dark.png), [no script](sacramento-station-pages/16th-street-station-390-light-nojs.png) | [light](sacramento-station-pages/16th-street-station-1440-light.png), [dark](sacramento-station-pages/16th-street-station-1440-dark.png) |
| 8th & K, one platform | [light](sacramento-station-pages/8th-k-station-390-light.png), [dark](sacramento-station-pages/8th-k-station-390-dark.png) | [light](sacramento-station-pages/8th-k-station-1440-light.png), [dark](sacramento-station-pages/8th-k-station-1440-dark.png) |

## Deviations from the spec
- **The address leaves out the system** (`/sac/stations/16th-street-station/`). `stationsList.test.ts` fails if two systems of one region ever give the same one.
- **No map link yet.** `/sac/map/` doesn't exist; `StationPage.astro` marks where WP45 adds it.

## For WP43 (photos)
A photo listed for a station id in `stations/photos.json` shows on its page as it does in the pane. The page's figure (`ScheduledStation.astro › .sd-photo`) has had no picture to be looked at with.

## Rough edges
- A page's HTML is about 60 KB (14 gzip), most of it the whole day's times.
