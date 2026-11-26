# Caltrain.com Revamp

Pictures of the Claude Design canvas **Caltrain.com Revamp** (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X), exported 2026-11-25 with `pnpm design:shots`. Each board is rendered from the canvas's own files at its own size, so it is what the canvas shows; an interactive board shows its first state. `source/` holds each board's markup (`*.dc.html`), the canvas index (`canvas.json`) and the canvas's stylesheets: read them for exact copy, data and the states a picture doesn't show.

## Boards

| # | Board | Page | Size | Picture |
| --- | --- | --- | --- | --- |
| 1 | Now · 5:57 PM (interactive) | Screens | 390 × 844 | [01-Main.png](01-Main.png) |
| 2 | Plan · trip options (interactive) | Screens | 390 × 844 | [02-Trip.png](02-Trip.png) |
| 3 | On board · live trip (interactive) | Screens | 390 × 844 | [03-Ride.png](03-Ride.png) |
| 4 | Station · San Jose Diridon (interactive) | Screens | 390 × 844 | [04-Station.png](04-Station.png) |
| 5 | Station · facts and connections (interactive) | Screens | 390 × 844 | [05-StationMore.png](05-StationMore.png) |
| 6 | Timetable · your stations (interactive) | Screens | 390 × 844 | [06-Timetable.png](06-Timetable.png) |
| 7 | Alerts · sorted for you (interactive) | Screens | 390 × 844 | [07-Alerts.png](07-Alerts.png) |
| 8 | Now · 11:27 PM, dark (interactive) | Screens | 390 × 844 | [08-LateNight.png](08-LateNight.png) |
| 9 | Desktop · home | Screens | 1440 × 2000 | [09-Desktop.png](09-Desktop.png) |
| 10 | Live map · Line (interactive) | Live map | 390 × 844 | [10-LiveMapLine.png](10-LiveMapLine.png) |
| 11 | Live map · Area, San Jose Diridon (interactive) | Live map | 390 × 844 | [11-LiveMapArea.png](11-LiveMapArea.png) |
| 12 | Live map · Station, Diridon platforms (interactive) | Live map | 390 × 844 | [12-LiveMapStation.png](12-LiveMapStation.png) |
| 13 | Live map · desktop, Line | Live map | 1440 × 900 | [13-LiveMapDesktop.png](13-LiveMapDesktop.png) |
| 14 | System architecture | Under the hood | 1600 × 968 | [14-Architecture.png](14-Architecture.png) |
| 15 | Budgets and quality gates | Under the hood | 1200 × 968 | [15-Budgets.png](15-Budgets.png) |
| 16 | Motion and accessibility (interactive) | Under the hood | 1440 × 880 | [16-Motion.png](16-Motion.png) |
| 17 | Components, quick look | Components, quick look | 1296 × 2072 | [17-Components.png](17-Components.png) |
| 18 | Two pairings, side by side | Type options | 1040 × 1180 | [18-TypeSpecimen.png](18-TypeSpecimen.png) |
| 19 | Now · Archivo + Overpass Mono (interactive) | Type options | 390 × 844 | [19-NowArchivo.png](19-NowArchivo.png) |
| 20 | Timetable · Archivo + Overpass Mono (interactive) | Type options | 390 × 844 | [20-TimetableArchivo.png](20-TimetableArchivo.png) |

## Notes on the canvas

- *Screens*: **Caltrain.com, rethought: on a phone**
- *Screens*: Scenario: Thursday, Oct 22, 2026 at 5:57 PM. A rider with one saved trip, San Francisco to Palo Alto. Every Caltrain time shown is the real weekday schedule as published on caltrain.com today. Delays, track numbers and connecting-agency times are illustrative; the dashed logo wells hold each agency's own mark when supplied. Unofficial concept, not affiliated with Caltrain.
- *Screens*: Now. Opens on your trip instead of a promo carousel. One saved trip (kept on the device, no account) drives the countdown, fare, track and the one delay that matters. In Play, tap '6 stops' to expand each stop with its time.
- *Screens*: Plan. Duration bars on a shared time axis make the Express obvious without reading a single number. Fare and the tap-on, tap-off rule sit right where the choice is made.
- *Screens*: On board. The train glides between stops, eased between position updates. A reminder fires two stops out, and the tap-off nudge appears on arrival.
- *Screens*: Station. The Diridon construction notice becomes per-train track changes instead of a sitewide banner. Parking and Clipper are deep links; bikes show what this station has. 'Bikes board first' is systemwide, so it lives in the trip, not here.
- *Screens*: Station, scrolled. Connections as cards with a logo well each; one opens to a summarized schedule, the rest show their next departure. Elevators are live, ParkMobile and Clipper open the real services.
- *Screens*: Timetable. Only your two stations, anchored at now, built as a real table with headers so a screen reader can say 'Train 526, departs 6:20'. Full line and PDF are one tap away, and it works offline.
- *Screens*: Alerts. Sorted by whether they touch your trips. Planned changes say what they mean for you: your fare goes from $8.50 to $9.00 on Jan 1.
- *Screens*: Late night. Theme follows the system setting. When the last train is close, it takes over the screen, and once it's gone the screen says when service resumes.
- *Screens*: Desktop. Rider tasks come first: plan a trip, the live board, the whole line at a glance. News, board meetings and jobs move below the fold and into the footer. The page is fluid and stacks to one column on a phone.
- *Live map*: **Live map: one line, three zoom levels**
- *Live map*: Three snapped zoom levels instead of free zoom. Line: the whole corridor and every train, turned 40° on a phone so it fills the screen. Area: one station and its neighbours with every connection in its agency's colour; pinch in or tap a station to get here. Station: the platform plan with live tracks. Geometry is traced from real coordinates and simplified; connecting-agency times, delays and tracks are illustrative. Basemap: self-hosted Protomaps tiles built from OpenStreetMap data, cut to the corridor and capped at these three zooms, drawn with MapLibre GL. Unofficial concept, not affiliated with Caltrain.
- *Live map*: Line. One glance: the corridor, every train as a chip beside its marker, Express stops as big dots. Chips never cover the line; a hairline leads back to the marker when one has to move. Tap a station, or pinch in, and the map snaps to its Area.
- *Live map*: Area. North-up, 500 m scale. Caltrain stays black; each connection keeps its agency's colour and is labelled along its line like a street. The sheet lists the same connections with next departures and links to the full station page.
- *Live map*: Station. The plan is turned so north is to the right and the nine tracks become rows you read like a board. The closed track is hatched, the moved train is flagged where it was and where it is, and ramps are marked at every platform.
- *Live map*: Desktop. North-up with the panel on the left; the same three levels, with hover for a station's next two departures. Attribution sits where map attribution always sits, bottom right.
- *Under the hood*: **Under the hood**
- *Under the hood*: Every animation has a job and a reduced-motion twin. In Play, press 'Simulate reduced motion' to watch each one settle into a static state.
- *Components, quick look*: **Fifteen parts with character, before the full set**
- *Components, quick look*: Quick look, not the final system. Each tile is one component at system fidelity with its one-line character. The three devices behind them: the route mark (31 ticks, the 1863 line), railroad token names (Townsend, Platform, Signal, Caltrans, Gallery) and easings named Doors, Glide, Roll and Signal. Unofficial concept, not affiliated with Caltrain.
- *Type options*: **Type options: Atkinson pair vs Archivo + Overpass Mono**
- *Type options*: The two phone boards are the Now and Timetable screens with only the fonts swapped: Archivo for UI and reading, Overpass Mono for every scanned number. Compare against the originals on the Screens page. Both families are free on Google Fonts and self-hostable; weights and sizes are unchanged so the comparison is only the faces.
