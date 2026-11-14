# The kit — component spec

Package: `packages/ui`, namespace `window.Caltrain`. Every component has the same shape: `Name.tsx`, `Name.module.css`, `README.md`, `preview.html` with the `@dsCard` marker, an export in `src/index.ts`. Every component uses `--ct-*` tokens only (no raw hex), keeps React 18/19 compatibility, renders real elements, and has a reduced-motion twin for any motion. The README is the detailed spec; this page is the overview.

The app imports components from the `@caltrip/ui` barrel. `apps/web/astro.config.mjs` marks the component modules free of side effects (they only import their own CSS module), so an island carries only the components it uses.

Card groups for `@dsCard`: **Actions**, **Trains**, **Time**, **Content**, **Navigation**, **Overlays**, **Map**, **Foundations**, **Feedback**.

## Three devices behind everything

1. **The route mark** — a hairline with 31 ticks (one per station, San Francisco to Gilroy): the only ornament. Divider, progress line, empty state.
2. **Railroad names** — tokens are already named; components keep the vocabulary: Doors (sheets open like train doors), Signal (the live pulse), Platform (sheets), Gallery (two-level layouts).
3. **Four easings** — Doors 220ms settles; Glide for map positions; Roll 180ms for small UI; Signal 1.6s pulse. Trains don't bounce: no overshoot anywhere.

## Foundations

### RouteMark
Hairline with 31 evenly spaced ticks. Props: `progress?: number` (0–1, fills ticks up to it in `ink`, rest `hairline`), `active?: number` (index of the current station, drawn as a ring), `orientation?: "horizontal" | "vertical"`, `labelled?: boolean` (adds `aria-label="Caltrain line, 31 stations"`; otherwise `aria-hidden`). Height 12px horizontal. Motion: progress animates with Glide; ticks never animate individually. Preview: three variants (plain, 40% progress, vertical).

### LiveDot
8px `good` dot with the Signal pulse ring (1.6s, `cubic-bezier(.2,0,0,1)`), paired text "Live · 8 s ago". Props: `ageSeconds: number`, `stale?: boolean` (over 90 s: dot turns `late`, text "Stale · 2 min", no pulse). Text is always present; the dot is `aria-hidden`.

### Skeleton
Shimmer placeholders shaped like the component they stand in for: `variant: "row" | "card" | "time" | "text"`, `lines?: number`. Shimmer is a 1.4s linear gradient sweep; reduced motion: static `surface-2`. `aria-busy` on the container, hidden text "Loading".

### Provenance
The data-source line under tables and cards. Props: `source: "schedule" | "live" | "illustrative"`, `detail?: string` (e.g. "Tracks appear for the next hour, from live data."), `asOf?: Date`. Copy: schedule → "From the published timetable", live → "Live from 511, updated 8 s ago", illustrative → "[ILLUSTRATIVE] values for the prototype". 12px `ink-3`, `.ct-text-small`.

### Icon
Stroke icons, 24px grid, `stroke-width` 1.8, round caps; the set the screens need: clock, route, list, pin, alert, check, chevron-down, chevron-right, arrow-right, arrow-swap, bell, search, globe, download, bike, elevator, parking, wifi, back, north, close, map. Props: `name`, `size?: 16|20|24`, `label?: string` (absent → `aria-hidden`). Preview: the whole set in a grid.

## Trains and time

### TimeDisplay
A clock time in `time-hero` (34px) or `time` (16px) with a smaller meridiem. Props: `time: string` (`"18:20"` 24-hour, rendered `6:20 PM`), `size`, `muted?: boolean`. Tabular figures; the meridiem is `font-size:14px;font-weight:600;margin-left:3px`. Never shows seconds.

### TrackPill
"Trk 6" in `mono` 11px, 1px `border`, `radius-badge`, padding 1px 5px. Props: `track: string | number`, `changed?: { from: string }` → renders in `sand`/`sand-ink` with hidden text "moved from track 2". Props-only; shows nothing when `track` is absent (tracks exist only in the live window).

### DelayTag
"+4" in `late-ink` 12px/800 with hidden " minutes late"; `onTime` variant renders a check icon + "On time" in `good`. Props: `minutes?: number`, `onTime?: boolean`. 0 minutes = onTime.

### DepartureRow
One train on a station board or the Now screen's "Also leaving". Anatomy: TrainChip or ServiceBadge (prop `label: "chip" | "badge"`), TimeDisplay (16px) with optional DelayTag and TrackPill, destination or arrival, trailing minutes-until ("in 25 min", `ink-2`). Min height 48px; the whole row is one `<a>` when `href` is given. Props: `train`, `service`, `departs`, `arrives?`, `delayMinutes?`, `track?`, `trackChangedFrom?`, `trackSoon?: boolean` (in the live feed without a track yet: a dashed "track soon" pill), `boarding?: boolean` (row tinted `signal` at 10% over `surface`, text 800), `departed?: boolean` (row text `ink-3`, chip `departed`), `href?`. The second line is "arr. 6:59 PM" (`arrives`) or "to San Jose Diridon" (`destination`); the trailing countdown reads "in 25 min", or "in 4 h 45 min" from an hour on.

### Cadence
Departures over the next hour as ticks on a time strip: now at the left, one tick per train coloured by service, label "every 15 min" or "next 6:20, 6:25, 6:48". Props: `now: Date`, `departures: { time, service }[]`, `windowMinutes?: 60`. Height 28px. Used on Plan and the desktop line board. Ticks are `aria-hidden`; the label carries the meaning.

### Timetable
The real table from the Timetable screen: `<table>` with `<caption>`, `<th scope="col">` Train / Leaves / Arrives / Ride, `<th scope="row">` holding a TrainChip, departed rows in `ink-3`, a now-line row (2px `signal` line that draws in with `ct-draw` .8s, label "5:57 PM · now" in `signal-ink`), the next train's row highlighted, and a Legend row at the bottom (Express, Limited, Local, Departed swatches). Props: `rows: TimetableRow[]` (a row may carry `href`: the chip links to the train's page, never underlined, with a 44px hit area inside the 36px row), `now?: Date` (leave it out for another day, as on the Weekend tab: no now line, nothing departed), `timeZone?`, `from`, `to`, `caption?`, `showTracks?: boolean`. Every row has `data-service`, so a page can hide Local rows in CSS ("Fastest only" without script). Row height 36px, next-train row 40px.

### Legend
Row of 16×12 swatches with labels, `aria-hidden` by default (the things it explains carry their own hidden text). Props: `items: { swatch: Service | "departed", label }[]`.

### StopsDisclosure
"39 min · 6 stops ⌄" button that expands an `<ol>` of stops with times; the last item is the rider's stop (ring in `signal`, "your stop" in `signal-ink`). `aria-expanded`, `aria-controls`; chevron rotates with Doors; list fades in, no height bounce. Props: `durationMinutes`, `stops: { name, time, isYours? }[]`, `defaultOpen?`.

### SavedTrip
The Now screen hero (`radius-hero`, `shadow-card`): DayPart eyebrow, origin → destination `h1`, inset `surface-2` block with ServiceBadge + "Train 526" + DelayTag, two TimeDisplays (hero) with StopsDisclosure between, a footer with "Leaves in **23 min**", TrackPill and fare pill, then two Buttons (Start this trip, Remind me) and an "Also leaving" list of DepartureRows. Props: the trip (`from`, `to`, `train`, `service`, `departs`, `arrives`, `stops`, `track?`, `fare`, `delayMinutes?`), `now`, `timeZone?`, `ageSeconds?`, `alsoLeaving: DepartureRow props[]`, `source?` (a Provenance line), `onReverse`, `onStart`, `onRemind`. `reverseHref` and `startHref` make the two real links when there is no handler, so the hero works before hydration. `reminded` makes Remind me a pressed toggle ("Reminder set"). For the late-night takeover, `eyebrow` replaces the DayPart word ("Last train tonight") and `notice` adds a `sand` strip under the title. "Leaves in" copes with GTFS times past midnight and reads "4 h 10 min" from an hour on. Reverse button is 44px with `aria-label`.

### DayPart
The eyebrow: "Your evening trip" (morning / midday / evening / late night from `now`) + LiveDot. Props: `now: Date`, `ageSeconds`, `label?: string` override.

## Content

### AlertCard
Alert sorted "touches your trips" first. Anatomy: 10px square status mark (`late` minor, `signal` major, `sand` planned), title 15px/800, body 14px `ink-2`, "what it means for you" line when `impact` is given ("Your fare goes from $8.50 to $9.00 on Jan 1"), chevron when `href`. Props: `severity: "minor" | "major" | "planned" | "info"`, `title`, `when?` (a dated line under the title: "Through Dec 31, 2026"), `body`, `impact?`, `affectsYou?: boolean` (adds the "Your route" prefix), `href?`, `headingLevel?`.

### StatusStrip
One-line route status that links to Alerts: status square + "Your route: 1 minor delay" + chevron; second line "Elsewhere: construction at San Jose Diridon through December. Not on this trip." Props: `status`, `headline`, `elsewhere?`, `href`.

### ConnectionCard
Accordion card for one connecting service at a station: LogoWell, name ("VTA Light Rail · Green Line"), one-line summary ("Every 15 min · platforms by the north plaza"), next departures per direction when open ("To Winchester 6:05 · 6:20 · 6:35"), fare note, deep link. Props: `agency`, `abbr?` (the LogoWell text when it differs from the agency: "HWY 17" for Santa Cruz METRO), `name`, `summary`, `directions?: { to, times[] }[]`, `note?`, `href?`, `linkLabel?`. Only one card in a list is open at a time (list manages it; `ConnectionCard` is controlled: `open`, `onToggle`). A station shows cards for its main connections and names minor ones on one "Also" line (the page's job, not the card's).

### LogoWell
36×28 dashed `border` well with a 9px/800 abbreviation (VTA, ACE, CAP COR, HWY 17) until an agency supplies a mark; `src?` renders an `<img>` instead. Never draws a real agency logo in code.

### EmptyState
RouteMark at 40% opacity, a title ("No trains for the next hour"), one line of body, optional `action` (a Button or a small form). Centered, 32px padding. `headingLevel` 1–4; 1 only when the empty state is the whole screen (Now with no saved trip).

### HeritageLine
A single quiet line of lineage for footers: "The oldest continually operating railroad west of the Mississippi, since 1863." with `.ct-text-small` `ink-3` and a 31-tick RouteMark above. Props: `text?` (default above), `showMark?`. No Kerouac quote in code until the source is confirmed (`docs/data.md`).

## Navigation and controls

### TabBar
Six destinations (Now, Plan, Timetable, Stations, Map, Alerts), 72px, each an `<a>` with icon + 12px label, `aria-current="page"` on the active one, badge count on Alerts (`signal` 16px pill with `on-signal` text, hidden text ", 1 alert, 1 affecting your trips"). Fixed to the bottom on phones; the top nav on desktop (`orientation="top"`). `orientation="responsive"` does both from one render in CSS (bottom bar below 960px, top nav from 960px), which is what the app's header uses. `hide` leaves destinations out. Pages under a fixed bar need bottom padding of `tab-bar` plus `env(safe-area-inset-bottom)`.

### SegmentedControl
3px padded `surface-2` track, `radius-control`, 36–40px items, the selected one `surface` with `shadow-float`. Two modes: `role="tablist"` with buttons (`items: { id, label }`, `value`, `onChange`) or links (`items: { label, href }`, `active`) — the live map's Line / Area / Station control and the Weekday / Weekend switch are both this. Selection moves with Roll.

### Toggle · Checkbox
Toggle: 44×26 track, `signal` when on, knob slides with Roll, `role="switch"` on a real `<button>`; always with a visible label. Checkbox: native `<input type="checkbox">` 18px with `accent-color: var(--ct-signal)` inside a `<label>` pill (the "Fastest only" pattern).

### Search
A `<form role="search">` with a labelled `<input type="search">` (placeholder "Station, train or help"), 44px, leading search icon, clear button when non-empty, results list slot. Props: `value`, `onChange`, `onSubmit`, `action?` (a URL string the form GETs when there is no `onSubmit` and before hydration; never a function), `name?` (default `q`), `label?`, `placeholder?`, `results?`.

## Overlays and feedback

### Sheet
Bottom sheet for phones: `surface`, `radius-card` top corners, grab handle (36×4 `border`), `shadow-sheet`; opens with Doors (translateY from 24px + fade, 220ms), no spring. Props: `open`, `onClose`, `title?`, `height?: "peek" | "half" | "full"`, children. Focus moves in on open and returns on close; Escape closes; `aria-modal` only in `full`. On desktop it renders as a side panel (`side="right"`).

### Dialog
Centered `<dialog>` (native element, `showModal`), 18px radius, title + body + actions; the destructive action is never red (red means service). Props: `open`, `title`, `children`, `actions`.

### Toast
Bottom toast above the TabBar: icon + one line + optional action, `ink` on `surface` (inverse in dark), slides up with Doors, stays 6 s or until dismissed, `role="status"`. Queue of one.

### OfflineBanner
Thin `sand` strip under the header: "Offline · timetable from Tue 22, last live times 5:57 PM". Appears with Roll; `role="status"`.

## Map

### TrainMarker
The dot on the line: 8–10px circle in `signal` / `limited-ink` / `ink-2` by service with a 1.8px `surface` ring; `heading?` draws a small direction notch. Props: `service`, `size`, `heading?`, `label` (hidden text "Express train 522 near Palo Alto"). Position is the map's job; the marker is a presentational element the map layer renders.

### Compass
40px round `surface` button showing a two-tone north arrow (long solid `signal` north half, short hollow `ink-3` south half) rotated by `-bearing`, Doors turn with a reduced-motion twin; tapping resets to north-up. Props: `bearing`, `onReset`. `aria-label="North, map turned 40 degrees; reset"`.

### ScaleBar
End-capped line with "10 km" / "500 m" label in 10px `ink-3`; `aria-hidden`.

### PlatformPlan
The Station tier plan as an SVG component: tracks as rows (north to the right), side + island platforms, tunnel band with ramp dots, depot/plaza/VTA labels, train pills on tracks, hatched closed platform. Props: `tracks: number`, `platforms`, `trains: { number, service, track, status: "boarding" | "arriving" | "departed" }[]`, `closed?: number[]`, `landmarks`. Labelled `role="img"` with a full text description. Layout is schematic; the README says so.

## Definition of done, per component

- README first sentence is the summary; it names the tokens it uses and when not to use it.
- preview.html shows every variant and a dark-theme instance (`<div data-theme="dark">` wrapper around a second mount).
- Keyboard: every control reachable and operable; focus ring visible (`--ct-link`, 3px).
- Contrast checked in both themes (axe clean on the preview).
- `pnpm build`, `pnpm check`, `pnpm ds:build` pass; the bundle has no `</script` and takes React from the page.
