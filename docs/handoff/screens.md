# Handoff — `screens` thread

Harvested verbatim from the thread's pull-request descriptions on 2026-10-24. Source material for pass 2; move anything still true into the specs and delete this file at the end of the pass.


## PR #2

First screen PR from the `screens` thread (docs/screens.md › Now), plus the shell every later screen reuses.

### What's in it
- **Shell** (`layouts/Base.astro`, `components/SiteHeader.astro`, `SiteFooter.astro`, `styles/app.css`): Caltrip mark, EN language disclosure, search link. TabBar is a fixed bottom bar on phones and the top nav from 960px, done in CSS so static pages ship no script. Skip link, HeritageLine footer, cross-document View Transitions (`@view-transition`, no client router, off under reduced motion). Dark theme follows the system setting via `tokens.css`.
- **Now** (`pages/index.astro`): SavedTrip hero (`client:load`), with "Also leaving" (154, 428), the tip card, StatusStrip (`client:visible`) linking to `/alerts`, and a Provenance line.
- The saved trip lives in `localStorage` (`caltrip.savedTrip`). The first visit stores the fixture rider's SF → Palo Alto. `/?trip=none` clears it and shows the EmptyState with the station picker. The picker is a GET form to `/plan`, so it works without JS too. The tip is passed into the island as a slot, so it shows only alongside a trip.
- Start this trip → `/ride/526`. Reverse → `/plan?from=palo-alto&to=san-francisco`. Remind me is a pressed toggle kept in `localStorage`. Those routes arrive in the next PRs.

### Stand-ins to swap
`@caltrip/data` isn't merged, so **`apps/web/src/data/`** mirrors the types and the 2026-10-22 scenario in docs/data.md: published times, plus illustrative tracks, delays, status, alerts and connections. Every page imports only from `../data`, so the swap touches one directory. Station zones are as published on caltrain.com, pending GTFS `stops.txt`.

Kit stubs in `apps/web/src/stubs/`, each following docs/kit.md props (extra props are commented "Not in the kit spec"):

`IconStub` · `RouteMarkStub` · `LiveDotStub` · `ProvenanceStub` · `TimeDisplayStub` · `TrackPillStub` · `DelayTagStub` · `DepartureRowStub` · `StopsDisclosureStub` · `DayPartStub` · `SavedTripStub` · `StatusStripStub` · `EmptyStateStub` · `HeritageLineStub` · `TabBarStub` · `SearchStub`

Props the kit may want to adopt: `DepartureRow.destination` / `untilMinutes` / `trackPending`, `SavedTrip.startHref` / `reverseHref` (the hero works before hydration), `TabBar orientation="responsive"`, `Search.action` (HTML-first form).

### Verification (Playwright, 390×844 and 1440×900, light and dark)
- `pnpm build && pnpm check` green.
- JS off: the hero, times, tip and status all render from HTML.
- Keyboard walk: skip link → brand → 5 tabs → EN → search → reverse → stops disclosure → Start → Remind → both rows → status strip → footer. Focus ring is visible on every stop.
- LCP is HTML (the hero/tip text).
- axe (WCAG 2.1 AA): **clean in light**. In dark, 2 contrast failures sit in the kit, not here: white on dark-theme `signal` (#ff5a5f) is about 3:1 for `ServiceBadge` express and `Button` primary (and `TrainChip` express). I haven't touched `packages/ui`; flagging this for the kit thread.
- Script budget: **73 KB gzip / 65 KB brotli**. `react-dom/client` 19.3 alone is 64 KB gzipped, so the 70 KB budget holds only if it's measured brotli-compressed (what static hosts serve). It needs a decision: count brotli, or drop the StatusStrip island (−1.6 KB), or move islands to Preact compat.


## PR #4

Stacked on #2 (`screens: Now`). Review that first; this PR's diff is only the Plan screen.

### Plan (`/plan`)
- **Cadence** strip at the top (`client:visible`): SF southbound, next hour, label "Next 6:20, 6:25, 6:48".
- **Origin / destination** selects with a 44px swap button. Leaving now · 5:57 PM. The pair is synced to `?from=&to=`. Pairs the fixture doesn't carry (the Now screen's reverse button sends PA → SF) show an EmptyState with a way back.
- **Options**: the next five trains as duration bars on one shared time axis. The Express bar is visibly shortest, and a delay adds a `late` stub after the bar. Each row carries ServiceBadge, train number, times, DelayTag, duration and fare; the bars are `aria-hidden` and the text carries the meaning.
- **Tap-on / tap-off reminder where the choice is made**: each option is a native `<details name="plan-option">` (exclusive accordion, no script). Opening one shows "Tap on with Clipper at San Francisco before you board, and tap off at Palo Alto." plus "Ride the 526" → `/ride/526`. The first option starts open.
- **Fastest only** Checkbox hides Local trains through CSS `:has`, so it works with JS off. The island adds the "2 of 5 trains" live count.

### New stubs
`CadenceStub` · `CheckboxStub`

### Verification
- `pnpm build && pnpm check` green.
- 390×844 and 1440 in light and dark.
- JS off: everything renders, and Fastest only filters (2 of 5).
- Keyboard: selects → swap → Fastest only → each option summary → Ride link. Focus ring on every stop (the checkbox's ring is on its label pill).
- axe: clean in light. In dark, only the kit's `ServiceBadge` express contrast fails (see #2).
- Script: 73 KB gzip / ~65 KB brotli, the same React floor as #2.


## PR #6

Stacked on #4 (`screens: Plan`), which is stacked on #2. This diff is only On board.

### On board (`/ride/[train]`)
- Static pages for every fixture train known at two or more stops: the southbound evening trains 522 … 164.
- **Vertical route mark for this trip**: one row per station from the rider's origin to their stop. Scheduled stops carry times; stations the train passes are hairline ticks (the route-mark device). The ridden part of the line is drawn in `ink`. The train marker moves with `transform` on the **Glide** easing, with no transition under reduced motion.
- **Next stop large** (32px), with its time and countdown. Before departure it reads "Boards at San Francisco · 6:20 PM · leaves in 23 min · Trk 6". After the last stop it reads "Arrived".
- **Arrival** line with the delay applied.
- **"Remind me two stops out"** Toggle (`role="switch"`). It fires a `role="status"` notice: "Two stops to Palo Alto: Redwood City, then yours."
- **Tap-off nudge** on arrival: "You're at Palo Alto. Tap off with Clipper on the platform as you leave."
- **Without live data**: positions are interpolated on scheduled times and the Provenance line says so. "Replay this ride" plays the published schedule at 60×, so Glide, the reminder and the tap-off nudge can be seen in the prototype.
- Trains where the fixture only knows the end stops (everything but 526) show the stations between as ticks with a note that their stops come from GTFS. The reminder falls back to "5 minutes out" for those, and says why.

### Stub changes
- New: `ToggleStub`.
- `DepartureRowStub.untilMinutes` → `minutesUntil`, matching the kit's DepartureRow in #3.

### Verification
- `pnpm build && pnpm check` green.
- 390×844 and 1440 in light and dark; JS-off renders the full panel and stop list.
- Replay tested with Playwright's fake clock: switch on, then t+20 s next stop San Mateo, t+30 s two-stops notice, t+45 s tap-off notice.
- Keyboard: back link → reminder switch → replay → footer, focus ring visible.
- axe: clean except the kit's dark `ServiceBadge` express contrast (see #2).


## PR #7

Stacked on #6 (`screens: On board`). This diff is only Station.

### Station (`/stations/[id]`, plus `/stations`)
- **31 static station pages**. The header has the name, "Zone 4", and a LiveDot when the board carries live (illustrative) values.
- **Construction at Diridon becomes per-train TrackPills**: 153 shows `Trk 4` in sand with "moved from 2". There's no station-wide banner; the Provenance line says why tracks differ.
- **Direction SegmentedControl** (tablist with arrow keys, Home and End) over **DepartureRows**:
  - Diridon NB: 153 boarding · Trk 4 moved from 2, 527 Trk 3, 155 "track soon".
  - SF SB: the last 10 min of departed trains greyed, then the next 90 min, each row linking to `/ride/N`.
  - With JS off, both directions render under headings and the tablist hides. This uses a `<noscript>` rule in `Base.astro` (`.ct-nojs-show`, `.ct-js-only`).
- Honest gaps: SF northbound says "end of the line". Stations the fixture has no board for say so and point to GTFS.
- **Facts grid**: elevators (Diridon: "All working" [ILLUSTRATIVE]; elsewhere "Status arrives with live data"), ParkMobile, Clipper, bikes.
- **Connections**: ConnectionCards with dashed LogoWells (VTA, ACE, CAP COR, HWY 17, AMTK, GRHD, MST), one open at a time, each linking to the agency's own site. Times are labelled illustrative.
- **Live map link** → `/map/<id>/platforms`. That route comes from the `map` thread, so it 404s until that merges.
- **`/stations` index**: 31 stations grouped by zone, all plain links. The search island filters as you type and reads `?q=`. The header's search button lands here focused (`#station-search`).

### New stubs
`SegmentedControlStub` · `LogoWellStub` · `ConnectionCardStub`

### Verification
- `pnpm build && pnpm check` green; 46 pages.
- 390×844 and 1440 in light and dark; JS-off renders both directions and every connection panel.
- Tabs: ArrowRight → Southbound selected. Accordion: opening ACE closes VTA. Search `?q=palo` → 1 of 31.
- axe: clean except the kit's dark express contrast (see #2).
- Script: about 73 KB gzip on boards, 70 KB on `/stations`.
- Known gap: the boards and connections are `client:visible`, so a tap that lands before an island hydrates is lost (seen in testing, when a click scrolled the list into view). Swapping to `client:idle` would close that gap.


## PR #9

Stacked on #7 (`screens: Station`). This diff is only Timetable.

### Timetable (`/timetable`)
- **Two stations, anchored at now**: SF → Palo Alto, all 12 fixture trains.
- **Table**: a real `<table>` with `<caption>`, `th scope="col"` Train / Leaves / Arrives / Ride, and `th scope="row"` TrainChips that link to `/ride/N`.
- Departed rows are `ink-3`. The now-line row (2px `signal`, draws in over 0.8 s, static under reduced motion) reads "5:57 PM · now". The next train's row is 40px and highlighted. The Legend sits in `<tfoot>`.
- **Weekday / Weekend** SegmentedControl. Weekend shows an EmptyState saying the fixture doesn't carry it; no times are invented. With JS off, both panels render.
- **Fastest only** hides Local rows via CSS `:has`, so it works without JS too (4 of 12).
- **Download PDF** is `window.print()` with a print stylesheet that drops the chrome. It's hidden without JS.
- **Whole line, all stations** links out to caltrain.com; the fixture has no whole-line data.
- **Saved offline**: `public/sw.js`, registered from this island only. Pages are network-first with a cache fallback; `/_astro/*` and fonts are cache-first, matched by path (the preview server sends `Vary: Origin`, and Astro retries with `?astro-retry=`). The island seeds the cache with the page and every asset it loaded. With the network off, a reload renders, hydrates, shows "Saved offline", and shows the OfflineBanner: "Offline · timetable from Thu 22, last live times 5:57 PM".

### New stubs
`TimetableStub` · `LegendStub` · `OfflineBannerStub`

### Verification
- `pnpm build && pnpm check` green.
- 390×844 and 1440 in light and dark; JS-off renders the full table.
- Playwright: "Saved offline" appears; Fastest only → 4 rows; Weekend tab; then `setOffline(true)` + reload → 12 rows, island hydrated, banner shown.
- axe: clean except the kit's dark express contrast (see #2).
- Script: 73.5 KB gzip, the same React floor.


## PR #10

Stacked on #9 (`screens: Timetable`). This diff is only Alerts, plus one shell fix.

### Alerts (`/alerts`)
- **Sorted: touches your trips → system-wide → planned**, in three labelled groups.
  - On your trips · SF → Palo Alto: the 154 running 4 min late. "What it means for you: If you take the 154, you reach Palo Alto at 7:18 PM instead of 7:14 PM."
  - Across the line: construction at San Jose Diridon, through Dec 31, 2026.
  - Planned: the fare change, "What it means for you: $8.50 → $9.00 on Jan 1 for San Francisco to Palo Alto"; then the Holiday Train on Dec 5, 2026.
- Each AlertCard pairs its status square with a word (Minor delay / Notice / Planned), so colour never carries the meaning alone. The Alerts tab badge counts the one alert on your trips.
- **No island**: the cards have no interaction, so the page ships **0 KB of script**. It can become an island when the SSE service pushes alerts. This differs from the island column in docs/screens.md, deliberately.

### Shell fix
`.ct-sr` lived only in the kit bundle (`packages/ui/src/components/sr.css`), so a page that imports no kit component showed its hidden text. Alerts was the first such page. The same rule now sits in `styles/app.css`.

### New stubs
`AlertCardStub` (extra prop `when` for the dated eyebrow).

### Verification
- `pnpm build && pnpm check` green.
- 390×844 and 1440 in light and dark.
- axe clean in all four.
- JS-off identical to JS-on.


## PR #11

Stacked on #10 (`screens: Alerts`). This diff is only the desktop home. It's the last PR of the stack.

### Desktop (`/` at ≥ 960px)
- **Rider tasks first**, beside the saved-trip hero:
  - **Plan a trip**: a plain GET form to `/plan`, no script.
  - **Live board**: SF southbound, the next 4 trains linking to `/ride/N`, plus "All departures at San Francisco".
  - **The line at a glance**: one Cadence per station the fixture has a board for (SF southbound, Diridon northbound). The card says every station's cadence comes from GTFS.
- **Below the fold**: News, Board meetings and Jobs cards linking to caltrain.com, plus the footer line. I don't know caltrain.com's exact paths, so all three point to the home page instead of guessed deep links.
- TabBar is the top nav (from #2). At phone width the page stays exactly the Now screen; the desktop sections are `display: none` there.

### Late night: not built, and why
docs/screens.md › Late night needs **tonight's last train** and **when service resumes**. The fixture has neither: its latest SF → Palo Alto train, the 164 at 8:55 PM, is the last one it *carries*, not the last of the night. Building the takeover on it would invent timetable data. The dark theme part already works everywhere from the system setting. The hero takeover is a small change once `@caltrip/data` exposes last/first trains from GTFS.

### Whole stack at a glance (#2 → #4 → #6 → #7 → #9 → #10 → this)
- 48 static pages. Every route was verified at 390×844 and 1440 in light and dark, with JS off, by keyboard walk, and with axe.
- **axe**: clean in light everywhere. In dark, the only failures are the kit's white-on-`signal` (#ff5a5f, about 3:1) on `ServiceBadge` express, `Button` primary and `TrainChip` express.
- **Script**: Now 75 KB gzip / 65 KB brotli. Island pages 70–74 KB gzip; Alerts 0. `react-dom/client` alone is 64 KB gzipped, so the 70 KB budget holds only if counted brotli-compressed.
- **Stubs to swap when the kit merges** (all in `apps/web/src/stubs/`): Icon, RouteMark, LiveDot, Provenance, TimeDisplay, TrackPill, DelayTag, DepartureRow, StopsDisclosure, DayPart, SavedTrip, StatusStrip, EmptyState, HeritageLine, TabBar, Search, Cadence, Checkbox, Toggle, SegmentedControl, LogoWell, ConnectionCard, Timetable, Legend, OfflineBanner, AlertCard.
- Note for that swap: the kit's DayPart / SavedTrip / Cadence take `now: Date` and call `getHours()`. On a UTC build server that renders 00:57 instead of 5:57 PM, so those need a Pacific-time clock.
