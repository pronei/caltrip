# Screens

Phone frame 390×844; desktop 1440 fluid. Astro pages, HTML first, React islands only where a component works (`client:visible`, `client:idle`; `client:load` only for the Now hero). No client-side router: View Transitions between pages. Every screen renders complete from fixtures with JavaScript off, then live parts stream in.

Routes:

| route | screen | islands |
| --- | --- | --- |
| `/` | Now | SavedTrip, StatusStrip |
| `/plan` | Plan | trip options list, Cadence |
| `/ride/[train]` | On board | live position, stop reminders |
| `/stations/[id]` | Station | DepartureRows, ConnectionCards |
| `/timetable` | Timetable | Timetable (offline-capable) |
| `/alerts` | Alerts | AlertCards |
| `/map`, `/map/[station]`, `/map/[station]/platforms` | Live map: Line, Area, Station tiers | MapLibre |

## Now (`/`)
Opens on the rider's one saved trip (kept in `localStorage`, no account). Header: Caltrip mark, language button (EN), search button. Body: SavedTrip hero (train 526 Express 6:20 → 6:59, 39 min · 6 stops disclosure, "Leaves in 23 min", Trk 6, $8.50, Start this trip / Remind me, Also leaving: 154 Local 6:25 → 7:14 +4 min, 428 Limited 6:48 → 7:29 On time), a tip card ("Miss the 6:20? The 6:25 Local still gets you to Palo Alto first, around 7:18 with today's delay."), StatusStrip linking to Alerts. TabBar. No saved trip → EmptyState with a station picker.

## Plan (`/plan`)
Origin/destination with swap, departure time (now), options as duration bars on one shared time axis so the Express is obvious without reading a number; each option: ServiceBadge, times, duration, fare, tap-on/tap-off reminder where the choice is made. "Fastest only" Checkbox. Cadence strip at the top.

## On board (`/ride/[train]`)
Vertical RouteMark for this trip with the train gliding between stops (Glide between position updates), next stop large, ETA, reminder "two stops out" toggle, tap-off nudge on arrival. Works without live data (schedule positions, labelled).

## Station (`/stations/[id]`)
Header: name, zone ("Zone 4"), LiveDot. Construction notice becomes per-train TrackPills with `changed` ("moved from 2"). Direction SegmentedControl. DepartureRows from the published schedule, the last 10 min departed then the next 90 min (Diridon NB: 5:58 Local 153 boarding Trk 4 moved from 2 · 6:22 Express 527 Trk 3 · 6:28 Local 155 track soon · 6:43 Limited 429 · 6:58 Local 157). Every station has a board in both directions; an end of the line or an empty window says so. Facts grid: Elevators (live), ParkMobile deep link, Clipper deep link, Bike racks. Connections: ConnectionCards with LogoWells (VTA Green Line, VTA buses 22 · 64A · 64B · 68 · Rapid 500 · 522 · 568, ACE, Capitol Corridor, Highway 17 Express; also Amtrak Coast Starlight and Thruway, Greyhound, Monterey-Salinas Transit). Link to the live map's Station tier.

## Timetable (`/timetable`)
Two stations only, anchored at now, Weekday/Weekend SegmentedControl, Fastest-only Checkbox, the Timetable component with Legend, "Whole line, all stations" link, PDF download, "Saved offline" indicator. Works offline from the cached GTFS.

## Alerts (`/alerts`)
Sorted: touches your trips → system-wide → planned. AlertCards; planned fare change says what it means for the rider ("$8.50 → $9.00 on Jan 1").

## Late night
Same Now screen under the dark theme (system setting). When the last train is close it takes over the hero; after it has gone the hero says when service resumes.

## Desktop
Rider tasks first: plan a trip, the live board, the whole line at a glance (Cadence per station), with news, board meetings and jobs below the fold and in the footer. Fluid; stacks to one column at phone width. TabBar becomes the top nav.

## Live map (`/map…`) — see `map.md`
Three snapped tiers (Line / Area / Station) in a SegmentedControl; phone Line tier turned 40° so the corridor fills the screen; Area is north-up at 500 m; Station is the PlatformPlan. Sheet below the map carries the trains count + Legend (Line), connections (Area), boarding now (Station).
