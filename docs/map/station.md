# Map: the Station view

Part of [`../map.md`](../map.md). The kit's PlatformPlan with no basemap, north to the right, laid out in pixels (crisp from 320 to 720px; Diridon's nine tracks scroll). Code: `baymap/station.tsx`, `baymap/platform.ts`.

**A train is drawn only in one of three states**, each with a banner:

| state | when | banner |
| --- | --- | --- |
| Now arriving | from 60 s (`ARRIVING_S`) before 511's expected arrival | "Now arriving · Express 522 · southbound platform" |
| At the platform | from the arrival to 511's expected departure | "At the platform · Express 522 · boards now, leaves 6:39 PM" |
| Now departing | for 30 s (`DEPARTING_S`) after the departure | "Now departing · Express 522 · next stop Mountain View" |

- **The timetable alone never puts a train at the platform.** Times are 511's events for the stop (`arrivesAt`, `leavesAt`); with no arrival event, `expectedAt`. A departure counts only when its provenance isn't `schedule` and it isn't cancelled.
- **511's position wins:** a train marked `boarding`, or one the `network` view *reports* standing here, is at the platform for as long as that holds. An estimated place never holds a train.
- Where a train's run starts it is never "Now arriving". A train ending its run here isn't in the station's departures, so it isn't drawn.
- One train per track, the earlier first (a standing one before one arriving).
- **A stale view draws no train and no banner**, and the sheet says "Live times are out of date". With no live view the sheet says there are no live times, never that no train is there.
- **The next train** on an empty track is a still, dashed outline with its number and "in 13 min" ("in 13 min, scheduled" from the timetable alone), counted to its departure with its delay, the same figure as the departures list (`minutesAway`), within 60 minutes.
- A train's track is its direction's; on Diridon's illustrative plan, the board's.
- Motion: Arrive in (solid, its number never fades), Glide to the middle, Depart out; the banner's dot is the Signal pulse, still when departing. Reduced motion: in place.
- Screen readers: the plan is one described image; the banners are one polite region, each state heard once.
