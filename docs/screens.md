# Screens

Phone frame 390×844; desktop 1440 fluid. Astro pages, HTML first, React islands only where a component works (`client:visible`, `client:idle`; `client:load` only for the Now hero). No client-side router: cross-document View Transitions between pages (off under reduced motion). Every screen renders complete from the build with JavaScript off, then islands take over. Every component comes from `@caltrip/ui`; `apps/web` has no stand-ins.

"Now" is the rider's clock, read in America/Los_Angeles, and the service day comes from the GTFS calendars (see Live, the clock and offline). Times come from the published GTFS and say so; delays, boarding, positions and alerts come from 511 through `services/live` and say how fresh they are. With `PUBLIC_SCENARIO=1` (development, tests and screenshots only) the app runs at the fixture scenario's moment instead (Thursday, October 22, 2026, 5:57 PM; `docs/data.md`), with its illustrative tracks, delays, alerts and connection times, labelled. The descriptions below give the scenario's values as examples.

Routes:

| route | screen | islands |
| --- | --- | --- |
| `/` | Now | SavedTrip (`client:load`). StatusStrip is static HTML until alerts go live (WP4) |
| `/plan` | Plan | Plan (options, Cadence, station bar) |
| `/ride/[train]` | On board, one page per train running on the service day | Ride |
| `/stations` | Station index | station search |
| `/stations/[id]` | Station | board, connections |
| `/timetable` | Timetable | Timetable (offline-capable) |
| `/alerts` | Alerts | none: 0 KB of script |
| `/map`, `/map/[station]`, `/map/[station]/platforms` | Live map: Line, Area, Station tiers | MapLibre (`map.md`) |
| `/schedule/[station].json` | not a screen: one schedule file per origin station | — |

## Shell
`layouts/Base.astro`, `components/SiteHeader.astro`, `SiteFooter.astro`, `styles/app.css`: Caltrip mark, EN language disclosure, search link to `/stations#station-search`. The TabBar (kit, `orientation="responsive"`) is a fixed bottom bar on phones and the top nav from 960px, in CSS. Its destinations are Now, Plan, Timetable, Stations, Map and Alerts, and Base marks Map on every `/map…` route. Below 960px the body is padded by `tab-bar` + `env(safe-area-inset-bottom)` so the footer clears the bar (#29). The header is lifted (`z-index`) because its `view-transition-name` makes it a stacking context. Skip link, HeritageLine footer, dark theme from the system setting. `<noscript>` rules: `.ct-nojs-show` reveals hidden tab panels, `.ct-js-only` hides script-only controls, `.ct-nojs-open` opens every accordion panel, `.ct-nojs-heading` shows per-panel headings.

## Every pair (D3, #62)
The build writes `/schedule/<origin>.json` for each of the 31 stations: that station's trains with their onward stops and times, grouped by service day (GTFS calendar), plus fares from it and the feed version (`@caltrip/data` `originFile`). Pages render the default pair (San Francisco → Palo Alto) into the HTML. When the rider picks another pair, an island lazy-loads `lib/trips.ts` (or `lib/hero.ts` on Now), fetches the origin's file and filters by destination with the pair queries (`nextTrips`, `tripsOn`, `lastDeparture`, `firstDeparture`). The schedule JSON is in no bundle, and the query code isn't in the initial script either. Pairs with no direct train say so, and South County riders are pointed to San Jose Diridon. `?at=<ISO>` sets the moment on Now and Plan (for screenshots and late-night checks) and is printed under the hero.

## Now (`/`)
Opens on the rider's one saved trip (kept in `localStorage` under `caltrip.savedTrip`; no account). The first visit stores San Francisco → Palo Alto; `/?trip=none` clears it. The SavedTrip hero: train 526 Express 6:20 → 6:59, "39 min · 6 stops" disclosure, "Leaves in 23 min", Trk 6, $8.50, Start this trip (→ `/ride/526`) and Remind me (a pressed toggle kept in `localStorage`, `caltrip.remind.<train>`), Also leaving: 154 Local 6:25 → 7:14 +4, 428 Limited 6:48 → 7:29 On time. Start and reverse are links in the HTML (`startHref`, `reverseHref` → `/plan?from=palo-alto&to=san-francisco`), so they work before hydration. Under the hero, shown only with the page's own trip: the tip card ("Miss the 6:20? The 6:25 Local still gets you to Palo Alto first, around 7:18 with today's delay.") and the StatusStrip linking to Alerts. Another saved pair is worked out from its origin's schedule file, schedule only, with a Provenance line in the card. With no saved trip: an EmptyState (`h1`) with a GET form to `/plan` that saves the pair.

### Late night
The same Now screen, under the dark theme when the system says so. `lib/hero.ts` `heroAt` decides the state from the schedule:
- **Last train close.** Tonight's last train leaves within the hour (the 12:05 AM 176 at 11:30 PM). It takes over the hero: the eyebrow says "Last train tonight", and a `sand` notice says "This is the last train to Palo Alto tonight. After it, trains run again at 4:55 AM." Nothing is listed under "Also leaving". If an earlier train leaves first, the hero shows that train and the notice says when the last one leaves.
- **Gone.** After the last train has left, the hero shows the first train back: the eyebrow says "Service resumes at 4:55 AM", "Leaves in 4 h 10 min", and the notice says "The last train to Palo Alto left at 12:05 AM. Trains run again at 4:55 AM."
- **First train soon.** Within 90 minutes of the first train the eyebrow says "First train this morning".
Weekends and holidays follow their calendars: after Friday night, service resumes at 7:55 AM. JS off shows the scenario's evening and says that the saved trip and late-night times need script.

## Plan (`/plan`)
Cadence strip on top ("Trains to Palo Alto, next hour"), then the shared station bar (origin, swap, destination on one row; a GET form with a "Show trains" button before hydration; picking the other end's station swaps them), then "Leaving now · 5:57 PM". Options are the next five trains as duration bars on one shared time axis, so the Express is obvious without reading a number; a delay adds a `late` stub. Each option is a native `<details name="plan-option">` (exclusive, no script) with ServiceBadge, number, times, DelayTag, duration and fare. Open, it shows the tap-on/tap-off reminder where the choice is made, and "Ride the 526" where a ride page exists. "Fastest only" (Checkbox) hides Locals through CSS `:has`, so it works without script; the island adds the live count. Any pair works (see Every pair); the page's Provenance line says the 154's delay is illustrative.

## On board (`/ride/[train]`)
One page per train running on the scenario's service day, northbound included. Vertical RouteMark for the trip from the rider's origin (the saved pair's stations where the train calls there, otherwise its ends) with scheduled stops and passed stations as ticks. The marker moves with Glide between schedule positions. Next stop large, ETA, arrival with the delay applied, "Remind me two stops out" Toggle (a `role="status"` notice), and a tap-off nudge on arrival. Works without live data (schedule positions, labelled). The "Replay this ride" control (60× schedule replay) is dev-only: the dev server or `?replay` (#27).

## Station (`/stations/[id]`, `/stations`)
Header: name, zone ("Zone 4", from the GTFS), LiveDot when the board carries live values. A station's own notices sit under the header. At Diridon that is "Construction at San Jose Diridon through December. Tracks change train by train…", labelled illustrative, and the construction shows up only as per-train TrackPills (`changed`: "Trk 2 → 4"), with no station-wide banner (#23). Direction SegmentedControl (tablist) over DepartureRows from the published schedule, the last 10 min departed then the next 90 min (Diridon NB: 5:58 Local 153 boarding Trk 4 moved from 2 · 6:22 Express 527 Trk 3 · 6:28 Local 155 "track soon" · 6:43 Limited 429 · 6:58 Local 157). Without script both directions render under headings. Every station has a board in both directions; the end of the line or an empty window says so. Facts grid: elevators, ParkMobile, Clipper, bikes. Connections: ConnectionCards with dashed LogoWells for the main services (VTA Green Line, VTA buses, ACE, Capitol Corridor, Highway 17 Express), one open at a time. Minor ones go on one line: "Also: Amtrak Coast Starlight and Thruway, Greyhound, Monterey-Salinas Transit." (`Connection.minor`). Link to the live map's Station tier.

`/stations` lists the 31 stations by zone as plain links. The kit Search filters as you type and GETs `/stations?q=` without script.

## Timetable (`/timetable`)
A compact header ("Timetable", the Saved offline state and a PDF button) over the shared station bar (#22). Below: Weekday / Weekend SegmentedControl and Fastest only. Weekday is the kit Timetable anchored at now: the trains from 40 min back to 3 h ahead, departed rows greyed, the now line, the next train highlighted. Track pills and delays show for the next hour, and chips link to `/ride/N` without underlines. Weekend is the whole Saturday after the scenario (Oct 24) with no now line, rendered at build time for the default pair. Other pairs fetch both from the origin's file. "Whole line, all stations" links to caltrain.com. Download PDF is `window.print()` with a print stylesheet. Without the scenario the HTML has a typical weekday's and weekend's whole timetables (no now line); after hydration the first tab becomes Today (the service running today, holidays included, 40 min back to 3 h ahead with the now line) and Weekend the coming Saturday, and no tracks or delays show. "Saved offline" appears once the service worker has kept the page (see Offline). An empty panel is one plain line rather than an EmptyState, to keep the page inside the script budget.

## Alerts (`/alerts`)
Sorted: touches your trips → across the line → planned, in three labelled groups. AlertCards pair the status square with a word, carry a dated line (`when`: "Through Dec 31, 2026", "Jan 1, 2027"), and say what an alert means for the rider ("$8.50 → $9.00 on Jan 1 for San Francisco to Palo Alto"). No island. The Alerts tab badge counts the alerts on the rider's trips.

## Desktop
From 960px the TabBar is the top nav, and Now becomes two columns. The hero is on the left. On the right are the rider's tasks: Plan a trip (a GET form), the live board (San Francisco southbound, the next four trains), and the line at a glance (a Cadence for the scenario's two boards). News, board meetings and jobs sit below the fold, linking to caltrain.com.

## Script budget
Every page stays within 2 KB gzip of `main` before WP1, and React is 67 KB of every island page (`docs/adr/0002-island-runtime.md`; WP5 revisits). Measure with `pnpm --filter @caltrip/web size` after a build.

## Live, the clock and offline
Every page renders from the build with no moment in it. Without script a page shows what is true all day: Now, Plan and each Station list the whole day's trains, weekdays and weekends (`components/DayTimes.astro` in a `<noscript>`), Timetable shows both whole days, and Ride shows its stops. Islands read the clock after hydration (`lib/live.ts` `useNow`) and work out the next trains from the station's schedule file (`lib/board.ts`, `lib/hero.ts`, `lib/trips.ts`), so the pages are right on any day, holidays and after-midnight trains included. `?at=<ISO>` still sets the moment on Now and Plan (schedule only).

Live values come from `services/live` (`PUBLIC_LIVE_URL`; the dev server uses `pnpm live:dev`). Now, Station, Ride, Map and Alerts subscribe after hydration through `lib/live.ts`: one stream per topic per page, shared by the islands that ask, with the client a lazy import. They lay 511's values over the schedule by run (train and scheduled instant): delays and expected countdowns, boarding and departed on the boards and the hero, the delay and 511's position on Ride, 511's positions over the timetable's estimates on the map, and alerts on Now's StatusStrip and the Alerts page. Every live value says where it came from: LiveDot shows "Live · 40 s ago" or "Stale · 3 min" (the service's own stale flag, judged per feed), and Provenance reads "Live from 511, updated 40 s ago" or "From the published timetable". With a replay (dev only) values are labelled illustrative and the page clock follows the recording's. A built site shows only `source: "511"`; with no live service it shows the schedule, labelled. `scripts/honest.mjs` checks a production `dist/` holds no fixture alert, track, delay, connection time or moment.

Kit gap: SavedTrip can't pass LiveDot's `stale`, so a live hero shows its own LiveDot and line under the card instead of in the eyebrow.

### Offline
`/sw.js` is built per deploy (`src/pages/sw.js.ts`) with its own cache name, and a new worker deletes older caches. Base registers it on every page and hands it what the page loaded before it took control. It keeps `/timetable/` (from install), Now, Plan, Alerts and ride pages as visited, only the last-visited station page, the four most recent `/schedule/*.json` (so a station's board still works out its departures offline), and the hashed build output. Offline, a page it doesn't have falls back to `/timetable/`; map pages need tiles and aren't kept. Islands keep their last live copy on the device (`localStorage`, up to 6 hours) and show it when the service can't be reached, always stale and with its age, and the provenance says it is this device's last copy, not current.

The OfflineBanner sits under the header on every page, driven by `navigator.onLine` and the service worker: "Offline · timetable saved Fri 13, live times as of 12:56 PM" (each part only when known), or "Offline · showing what's saved on this device".

## Live map (`/map…`) — see `map.md`
Three snapped tiers (Line / Area / Station) in a SegmentedControl. On phones the Line tier is turned 40° so the corridor fills the screen; Area is north-up at 500 m; Station is the PlatformPlan. The sheet below the map carries the trains count + Legend (Line), connections (Area) and boarding now (Station).
