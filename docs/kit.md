# The kit — component spec

Package: `packages/ui`, namespace `window.Caltrain`. Every component has the same shape: `Name.tsx`, `Name.module.css`, `README.md`, `preview.html` with the `@dsCard` marker, an export in `src/index.ts`. Every component uses `--ct-*` tokens only (no raw hex), keeps React 18/19 compatibility, renders real elements, and has a reduced-motion twin for any motion. The README is the detailed spec; this page is the overview.

The app imports components from the `@caltrip/ui` barrel. `apps/web/astro.config.mjs` marks the component modules free of side effects (they only import their own CSS module), so an island carries only the components it uses. For CSS that isn't enough (Astro attaches stylesheets from the module graph before tree-shaking), so `apps/web/kit-imports.mjs` rewrites the app's named imports from the barrel to the component modules at build time, and a page carries only its components' CSS. Import the kit by name: other forms (`import * as`, a default or side-effect import, `import()`) stop the build.

Card groups for `@dsCard`: **Actions**, **Trains**, **Time**, **Content**, **Navigation**, **Overlays**, **Map**, **Foundations**, **Feedback**.

## Three devices behind everything

1. **The route mark** — a hairline with 31 ticks (one per station, San Francisco to Gilroy): the only ornament. Divider, progress line, empty state.
2. **Railroad names** — tokens are already named; components keep the vocabulary: Doors (sheets open like train doors), Signal (the live pulse), Platform (sheets), Gallery (two-level layouts).
3. **The motion grammar** — six verbs, one file of values (`packages/ui/src/tokens/motion.json`, turned into `--ct-ease-*`, `--ct-dur-*` and `--ct-travel-*` by `pnpm tokens`) and one keyframe file (`packages/ui/src/components/motion.css`). **Arrive** (`cubic-bezier(0, 0, 0.2, 1)`: no ease-in, brakes to a clean stop) for anything entering or coming to rest; **Depart** (`cubic-bezier(0.4, 0, 1, 0.6)`: slow off the mark, 0.75 × the Arrive length) for anything leaving; **Glide** (`cubic-bezier(0.3, 0, 0.2, 1)`) between two visible places; **Roll** (`cubic-bezier(0.4, 0, 0.2, 1)`, 180ms) for small changes in place and every colour change; **Signal** (1.6s on the Arrive curve); **Carry** (Glide) for parts travelling to their place in the next state. **Doors** is the compound for surfaces: Arrive in over 220ms, Depart out over 165ms. **Rest** (150ms, `--ct-dur-rest`, `DUR.rest`) is not a motion but the wait before something shown on hover appears: a system card's peek, the map's pane button's name. Travel is 2, 8, 16 or 24px. Lengths follow distance (braking distance): `brake(px) = clamp(180, 120 + 14 × √px, 640)` ms. Four rules: a move interrupted by new data continues from where it is (retargeting); length follows travel (braking distance); every pulse and minute change runs on one clock; several keyed parts can carry at once. Figures (times, train numbers, tracks, delay minutes) never fade and never show an in-between value: the text swaps at once and travels at most 8px. Nothing overshoots or bounces, and nothing loops except the Signal pulse and the Skeleton's loading shimmer; every animation has a reduced-motion twin (positions change at once, a carry is instant, Signal stops, no haptics). The Motion card in the Design System shows all of it.

## Foundations

### Motion runtime
`packages/ui/src/lib/motion/`, exported from `@caltrip/ui` (and `window.Caltrain`), no dependencies, safe to import on the server. Values: `EASE`, `DUR`, `TRAVEL`, `easing(curve)`, `reducedMotion()` (read at call time), `cubicBezier`, `curveFn`. `brake(px)` and `brakeZoom(levels)` give lengths in ms. `move(el, to, { from?, curve?, ms?, px? })` animates with the Web Animations API and continues from where an element is if it is already moving (style properties only). `carry(el, key, quiet?)` glides an element from where its key was last seen (FLIP), measured by layout offsets inside its offset parent (give a carrying list `position: relative`); a hidden (zero-size) element is forgotten, `quiet` records without animating, and under reduced motion it records and does not animate. `beat(root)` phase-locks every looping animation under root to the document timeline (finite animations and transitions are left alone); `onMinute(fn)` fires on each wall-clock minute from one shared timer. `tick("land" | "change")` vibrates where supported, after a user gesture, never under reduced motion. React hooks: `useCarry(key)`, `CarryItem` (an `<li>` that carries under `carryKey`, for lists that close up), `usePresence(open)` (keeps a surface mounted while it Departs), `useRoll(value)` (rolls a figure 8px when its value changes). Classes from `motion.css`: `ct-arrive`, `ct-arrive-solid` (travel without fading, for figures), `ct-depart`, `ct-fade`, `ct-draw`, `ct-signal`, `ct-shimmer`, `ct-stagger` (inputs `--ct-from-x`, `--ct-from-y`, `--ct-ms`, `--i`). The app loads `motion.css` through `base.css`. The Motion card (`packages/ui/src/motion/preview.html`) demonstrates the verbs, braking distance, retargeting and the one clock, and a carry.

### RouteMark
Hairline with 31 evenly spaced ticks. Props: `progress?: number` (0–1, fills ticks up to it in `ink`, rest `hairline`), `active?: number` (index of the current station, drawn as a ring), `orientation?: "horizontal" | "vertical"`, `labelled?: boolean` (adds `aria-label="Caltrain line, 31 stations"`; otherwise `aria-hidden`). Height 12px horizontal. Motion: progress animates with Glide; ticks never animate individually. Preview: three variants (plain, 40% progress, vertical).

### LiveDot
8px `good` dot with the Signal pulse ring (`ct-signal`: 1.6s on the Arrive curve, phase-locked to the page's one clock with `beat()`), paired text "Live · 8 s ago". Props: `ageSeconds: number`, `stale?: boolean` (over 90 s: dot turns `late`, text "Stale · 2 min", no pulse). Text is always present; the dot is `aria-hidden`.

### Skeleton
Shimmer placeholders shaped like the component they stand in for: `variant: "row" | "card" | "time" | "text"`, `lines?: number`. Shimmer is `ct-shimmer`, a 1.4s linear gradient sweep from the shared keyframe file; reduced motion: the static bone. `aria-busy` on the container, hidden text "Loading".

### Provenance
The data-source line under tables and cards. Props: `source: "schedule" | "live" | "illustrative"`, `detail?: string` (e.g. "Tracks appear for the next hour, from live data."), `asOf?: Date`. Copy: schedule → "From the published timetable", live → "Live from 511, updated 8 s ago", illustrative → "[ILLUSTRATIVE] values for the prototype". 12px `ink-3`, `.ct-text-small`.

### Icon
Stroke icons, 24px grid, `stroke-width` 1.8, round caps; the set the screens need: clock, route, list, pin, alert, check, chevron-down, chevron-right, arrow-right, arrow-swap, bell, search, globe, download, bike, elevator, parking, wifi, back, north, close, map, layers (the map's Systems button). Four vehicle **kinds**, original drawings told apart by shape, never an agency's logo or wordmark: `commuter-train` (Caltrain, Regional rail), `metro-train` (BART), `light-rail` (VTA light rail, Muni Metro), `ferry`; `KIND_ICON` maps each system to its kind, and the map's system cards and picked badge use them. Props: `name`, `size?: 16|20|24` (17, 19 and 28 for the kinds), `label?: string` (absent → `aria-hidden`). Preview: the whole set in a grid and the kinds at 16, 20 and 28.

## Trains and time

### TimeDisplay
A clock time in `time-hero` (34px) or `time` (16px) with a smaller meridiem. Props: `time: string` (`"18:20"` 24-hour, rendered `6:20 PM`), `size`, `muted?: boolean`. Tabular figures; the meridiem is `font-size:14px;font-weight:600;margin-left:3px`. Never shows seconds. When `time` changes the new value shows at once and the whole time rolls 8px (from below if later, from above if earlier; `useRoll`); `muted` changes colour with Roll.

### TrainChip
A train number in a colour-coded box (Express, Limited, Local, departed grey) with the service as hidden text. The change into the departed colours is a Roll (none under reduced motion). Props: `number`, `service`, `departed?`, `size?: "md" | "sm"`, `signal?: boolean` (a Signal ring round the chip that grows to 1.4× on the page's beat, `--ct-signal-scale`; DepartureRow sets it in the boarding phase; never when `departed`, none under reduced motion).

### TrackPill
"Trk 6" in `mono` 11px, 1px `border`, `radius-badge`, padding 1px 5px. Props: `track: string | number`, `changed?: { from: string }` → renders in `sand`/`sand-ink` with hidden text "moved from track 2". Props-only; shows nothing when `track` is absent (tracks exist only in the live window).

### DelayTag
"+4" in `late-ink` 12px/800 with hidden " minutes late"; `onTime` variant renders a check icon + "On time" in `good`. Props: `minutes?: number`, `onTime?: boolean`. 0 minutes = onTime. When `minutes` changes between two late values the figure rolls 8px (from below when later, from above when it recovers); never on the first live value or to and from "On time".

### DepartureRow
One train on a station board or the Now screen's "Also leaving". Anatomy: TrainChip or ServiceBadge (prop `label: "chip" | "badge"`), TimeDisplay (16px) with optional DelayTag and TrackPill, destination or arrival, trailing minutes-until ("in 25 min", `ink-2`). Min height 48px; the whole row is one `<a>` when `href` is given. Props: `train`, `service`, `departs`, `arrives?`, `delayMinutes?`, `track?`, `trackChangedFrom?`, `trackSoon?: boolean` (in the live feed without a track yet: a dashed "track soon" pill), `boarding?: boolean` (row tinted `signal` at 10% over `surface`, text 800), `departed?: boolean` (row text `ink-3`, chip `departed`), `href?`. The second line is "arr. 6:59 PM" (`arrives`) or "to San Jose Diridon" (`destination`); the trailing countdown reads "in 25 min", or "in 4 h 45 min" from an hour on. Nearing departure is built in (`data-phase`): `calm` over 10 min, no motion; `soon` (10 to 2 min) the minutes figure rolls on each change; `boarding` (under 2 min, or `boarding`) the TrainChip gets its Signal ring beside the row's words; becoming `departed` dims the row with Roll and "Departed" Arrives 8px along the train's `direction` (`"nb" | "sb"`, from below without one). `data-vt="chip"` lets a page carry the row's chip into the next page (the time is not carried: the next page shows a different time).

### Cadence
Departures over the next hour as ticks on a time strip: now at the left, one tick per train coloured by service, label "every 15 min" or "next 6:20, 6:25, 6:48". Props: `now: Date`, `departures: { time, service }[]`, `windowMinutes?: 60`, `legend?: boolean` (the key under the strip). Height 28px (without the key). Used on Plan. Ticks are `aria-hidden`; the label carries the meaning. `CadenceKey` is the key on its own ("Each tick is a train leaving in the next hour", the Express, Limited and Local ticks, the now mark; `announce` exposes it), which Plan shows in an InfoTip beside the card's heading.

### Timetable
The real table from the Timetable screen: `<table>` with `<caption>`, `<th scope="col">` Train / Leaves / Arrives / Ride, `<th scope="row">` holding a TrainChip, departed rows in `ink-3`, a now-line row (2px `signal` line that draws in with `ct-draw`, 600ms on Glide, label "5:57 PM · now" in `signal-ink`), the next train's row highlighted, and a Legend row at the bottom (Express, Limited, Local, Departed swatches). Props: `rows: TimetableRow[]` (a row may carry `href`: the chip links to the train's page, never underlined, with a 44px hit area inside the 36px row), `now?: Date` (leave it out for another day, as on the Weekend tab: no now line, nothing departed), `timeZone?`, `from`, `to`, `caption?`, `showTracks?: boolean`. Every row has `data-service`, so a page can hide Local rows in CSS ("Fastest only" without script). Row height 36px, next-train row 40px.

### Legend
Row of 16×12 swatches with labels, `aria-hidden` by default (the things it explains carry their own hidden text). Props: `items: { swatch: Service | "departed", label }[]`.

### StopsDisclosure
"39 min · 6 stops ⌄" button that expands an `<ol>` of stops with times; the last item is the rider's stop (ring in `signal`, "your stop" in `signal-ink`). `aria-expanded`, `aria-controls`; chevron rotates with Doors (220ms, Arrive curve); the list fades in over 180ms (`ct-fade`) and leaves with Depart (`ct-depart`, 165ms, 8px), inert while it goes; no height animation. Props: `durationMinutes?`, `stops: { name, time, isYours? }[]`, `skipped?` ("· skips 9" after the count), `listOnly?`, `defaultOpen?`. `listOnly` is for a surface that is already a disclosure (a Plan row): no toggle, the count is a plain line that names the list, the list is shown at once and nothing animates.

### SavedTrip
The Now screen hero (`radius-hero`, `shadow-card`): DayPart eyebrow, origin → destination `h1`, inset `surface-2` block with ServiceBadge + "Train 526" + DelayTag, two TimeDisplays (hero) with StopsDisclosure between, a footer with "Leaves in **23 min**", TrackPill and fare pill, then two Buttons (Start this trip, Remind me) and an "Also leaving" list of DepartureRows. Props: the trip (`from`, `to`, `train`, `service`, `departs`, `arrives`, `stops`, `track?`, `fare`, `delayMinutes?`), `now`, `timeZone?`, `ageSeconds?`, `alsoLeaving: DepartureRow props[]`, `alsoLeavingClassName?` (a class on that block, so a page with its own list of those trains can hide it: Now from 960px), `source?` (a Provenance line), `onReverse`, `onStart`, `onRemind`. `reverseHref` and `startHref` make the two real links when there is no handler, so the hero works before hydration. `reminded` makes Remind me a pressed toggle ("Reminder set"). For the late-night takeover, `eyebrow` replaces the DayPart word ("Last train tonight") and `notice` adds a `sand` strip under the title. "Leaves in" copes with GTFS times past midnight and reads "4 h 10 min" from an hour on. Reverse button is 44px with `aria-label`.

### DayPart
The eyebrow: "Your evening trip" (morning / midday / evening / late night from `now`) + LiveDot. Props: `now: Date`, `ageSeconds`, `label?: string` override.

## Content

### AlertCard
Alert sorted "touches your trips" first. Anatomy: 10px square status mark (`late` minor, `signal` major, `sand` planned), title 15px/800, body 14px `ink-2`, "what it means for you" line when `impact` is given ("Your fare goes from $8.50 to $9.00 on Jan 1"), chevron when `href`. Props: `severity: "minor" | "major" | "planned" | "info"`, `title`, `when?` (a dated line under the title: "Through Dec 31, 2026"), `body`, `impact?`, `affectsYou?: boolean` (adds the "Your route" prefix), `href?`, `label?` (what the alert is about when it isn't lateness, "Elevator": replaces the severity's word and keeps its mark, #119), `headingLevel?`.

### StatusStrip
One-line route status that links to Alerts: status square + "Your route: 1 minor delay" + chevron; second line "Elsewhere: construction at San Jose Diridon through December. Not on this trip." Props: `status`, `headline`, `elsewhere?`, `href`.

### ConnectionCard
Accordion card for one connecting service at a station: LogoWell, name ("VTA Light Rail · Green Line"), one-line summary ("Every 15 min · platforms by the north plaza"), next departures per direction when open ("To Winchester 6:05 · 6:20 · 6:35"), fare note, deep link. Props: `agency`, `abbr?` (the LogoWell text when it differs from the agency: "HWY 17" for Santa Cruz METRO), `name`, `summary`, `directions?: { to, times[] }[]`, `note?`, `href?`, `linkLabel?`. Only one card in a list is open at a time (list manages it; `ConnectionCard` is controlled: `open`, `onToggle`). The panel fades in over 180ms and leaves with Depart (165ms, 8px, inert while it goes); its departure times Arrive at full opacity (`ct-arrive-solid`), staggered 30ms apart. A station shows cards for its main connections and names minor ones on one "Also" line (the page's job, not the card's).

### LogoWell
36×28 dashed `border` well with a 9px/800 abbreviation (VTA, ACE, CAP COR, HWY 17) until an agency supplies a mark; `src?` renders an `<img>` instead. Never draws a real agency logo in code.

### EmptyState
RouteMark at 40% opacity, a title ("No trains for the next hour"), one line of body, optional `action` (a Button or a small form). Centered, 32px padding. `headingLevel` 1–4; 1 only when the empty state is the whole screen (Now with no saved trip).

### HeritageLine
A single quiet line of lineage for footers: "Caltrain describes its line as the oldest continually operating rail system west of the Mississippi, serving the region since 1863." (Caltrain's own claim, attributed; `docs/facts.md`) with `.ct-text-small` `ink-3` and a 31-tick RouteMark above. Props: `text?` (default above), `showMark?`. No Kerouac quote in code until the source is confirmed (`docs/data.md`).

## Navigation and controls

### TabBar
Six destinations (Now, Plan, Timetable, Stations, Map, Alerts), 72px, each an `<a>` with icon + 12px label, `aria-current="page"` on the active one, badge count on Alerts (`signal` 16px pill with `on-signal` text, hidden text ", 1 alert, 1 affecting your trips"). Fixed to the bottom on phones; the top nav on desktop (`orientation="top"`). `orientation="responsive"` does both from one render in CSS (bottom bar below 960px, top nav from 960px), which is what the app's header uses. `hide` leaves destinations out. Pages under a fixed bar need bottom padding of `tab-bar` plus `env(safe-area-inset-bottom)`.

### SegmentedControl
3px padded `surface-2` track, `radius-control`, 36–40px items, the selected one `surface` with `shadow-float`. Two modes: `role="tablist"` with buttons (`items: { id, label }`, `value`, `onChange`) or links (`items: { label, href }`, `active`) — the live map's Bay / Area / Station control and the Weekday / Weekend switch are both this. `active: -1` marks none (no thumb, no `aria-current`). A link item can be dimmed (`disabled: true`): `ink-3` at 600, its `href` and tab stop kept with `aria-disabled="true"`, a click or Enter doing nothing; `describedBy` names the element that says why (the map's "No Caltrain station near the middle of the map"), so the colour never stands alone. Selection moves with Roll.

### Toggle · Checkbox
Toggle: 44×26 track, `signal` when on, knob slides with Roll, `role="switch"` on a real `<button>`; with a visible label, except `hideLabel`: the track alone, centred in a hit area at least 44px each way, the label and description moved into `.ct-sr` text so the switch keeps its name, for where something beside it already names it on screen (a system card's head). Checkbox: native `<input type="checkbox">` 18px with `accent-color: var(--ct-signal)` inside a `<label>` pill (the "Fastest only" pattern).

### Search
A `<form role="search">` with a labelled `<input type="search">` (placeholder "Station, train or help"), 44px, leading search icon, clear button when non-empty, results list slot. Props: `value`, `onChange`, `onSubmit`, `action?` (a URL string the form GETs when there is no `onSubmit` and before hydration; never a function), `name?` (default `q`), `label?`, `placeholder?`, `results?`.

### StationPicker
One station field (From or To). Closed: a `<button aria-haspopup="dialog">` named by its label and station, the name in `heading` type on up to two balanced lines (never cut), a chevron that turns with Roll. Open: the line itself, San Francisco to Gilroy, in the kit's Sheet (`height="full"`) below 960px and a popover (400px, 8px under the field, Arrive over `brake(8)`) from 960px. A combobox filter matches word starts of names and GTFS short names and keeps line order; each row is a 48px option on a 36px rail of LineStrip's rings (stop 8px, Express 12px plus the word, the other end 16px, this field's station filled), the rider's trip 6px `ink` between the two ends, skipped stretches dotted, zones as quiet marks. The other end's row says choosing it swaps the two; a station with `unserved` is listed and never chosen; `changeAt` adds one `sand` note where a run of stations needs a change. Saved trip (`saved`) and Near you (`findNear`, asked only on a tap) sit above the line when there is something to show. Props: `label`, `name`, `stations`, `value`, `onChange`, `other?`, `native?` (the `<select>`; the app draws it for readers without script and the closed field for everyone else, so hydrating moves nothing, #226), `saved?`, `findNear?`, `changeAt?`, `placeHref?`, `align?`. No `signal`: Express is a ring and a word, selection is weight, a check and `surface-2`.

## Overlays and feedback

### Sheet
Bottom sheet for phones: `surface`, `radius-card` top corners, grab handle (36×4 `border`), `shadow-sheet`; opens with Doors (Arrive: translateY from 24px + fade, 220ms), no spring, and leaves with Depart (165ms); a sheet that lands from the rider's tap gives a haptic tick where supported. Props: `open`, `onClose`, `title?`, `subtitle?`, `height?: "peek" | "half" | "full"`, `onHeightChange?`, `glance?`, `persistent?`, `side?: "bottom" | "right" | "auto"`, `position?`, children. Focus moves in on open and returns on close; Escape closes; `aria-modal` only in `full`. On desktop it renders as a side panel (`side="right"`; `"auto"` is a bottom sheet below 900px and the panel from 900px). The live map's sheet is `persistent`: a labelled region, never closed, never moving focus, its handle stepping peek → half → full → peek with the next step in its name ("Show more of the sheet", "Show the whole sheet", "Show less of the sheet"); full is not modal and reaches to 72px below the top, under the map's header; each step moves its height with Doors (220ms on the Arrive curve; at once under reduced motion; the side pane has no height to move); at peek `glance` makes the handle and header one button holding two lines (the picked train's next stop, or the count and the time, or the snapped station's next Caltrain) that opens it to half; the glance is phrasing content only, and a falsy one is none. At peek, keyboard focus entering the body asks for half. At half, the keyboard moving focus below the fold asks for full: the fold is judged in the body's content (the element couldn't be seen with the body scrolled to the top), since a browser scrolls the focused element into view before the focus event; only focus that matches `:focus-visible` counts, so a click or tap on something the rider scrolled to leaves it at half; never from 900px.

### Dialog
Centered `<dialog>` (native element, `showModal`), 18px radius, title + body + actions; the destructive action is never red (red means service). Props: `open`, `title`, `children`, `actions`. Opens with Doors (16px rise + fade, 220ms) and leaves with Depart (165ms); the leaving dialog is inert, so focus rests on the body for those 165ms before it returns to the opener.

### Toast
Bottom toast above the TabBar: icon + one line + optional action, `ink` on `surface` (inverse in dark), slides up 16px with Doors (220ms) and leaves with Depart (165ms, inert while it goes), stays 6 s or until dismissed, `role="status"`. Queue of one.

### InfoTip
An info button (44px, `aria-label` from `label`, `aria-expanded`, `aria-controls`) beside a heading that opens a small panel of rich content (`children`, optional `title`, `align: "start" | "end"`). A click, a tap, Enter or Space toggles it (Enter or Space on an open panel closes it, however it opened); Escape, wherever focus is, and a press outside close it and return focus to the button when it was in the panel. With a fine pointer that can hover it also opens after `delay` (350ms) on hover or keyboard focus, and closes when the pointer or focus leaves; a pointer click pins it. It never traps focus, never opens on its own, and moves (sideways, or above the button) to stay 8px inside the viewport. Opens with Roll (`ct-fade`); reduced motion: no animation. Used beside "The line at a glance" on Now and the Cadence card on Plan, always with a visible key on screen too.

### OfflineBanner
Thin `sand` strip under the header: "Offline · timetable saved Tue 22, live times as of 5:57 PM", or "Offline · showing what's saved on this device". Arrives in Roll's length (180ms, dropping 8px); `role="status"`.

## Map

### LineStrip
The line drawn straight for "the line at a glance": San Francisco left, Gilroy right, stations spaced by distance (Express stops larger, the rider's two larger still), the rider's trip as a thick `ink` segment named "Your trip", and the trains in two lanes (southbound above, northbound below, each named with an arrow): a 10px mark in the service colour with a notch the way it runs, solid for a position from 511 or a labelled fixture and hollow for one from the timetable, its number as a TrainChip (`sm`) and a DelayTag when late. Names (alerts, the rider's stations, the terminals, "Your trip", in that priority) sit in two rows under the lanes with dotted leaders to their stops; an alerted stop whose label has no room carries the kit's `alert` icon on the line, so colour is never alone; other stations are named on hover (centred over their own station) and on focus. Plain props: `stations` (`{ id, name, offset, express?, href? }`), `trains` (`{ train, offset, direction, service, serviceName?, delayMinutes?, provenance, where? }`), `trip`, `alerts` (`{ stationId, label }`), `sourceText`, `width`. The drawing is `aria-hidden`; a hidden ordered list says each train ("Express 513 southbound, between Millbrae and San Mateo, 4 min late, live from 511.") and the 30 stations are links, visually hidden until focused, when each shows as a 44px name over its stop. Pointer targets along the line are 44px tall duplicates outside the tab order. Fixed height `LINE_STRIP_HEIGHT` (214px). A new position glides (`left`, 600ms, Glide); numbers jump. `LineStripKey` is its always-visible key (services, solid against hollow with `solidLabel`/`hollowLabel`, "+N minutes late", "Your trip", stops).

### TrainMarker
The dot on the line: 8–10px circle in `signal` / `limited-ink` / `ink-2` by service with a 1.8px `surface` ring; `heading?` draws a small direction notch. Props: `service`, `size`, `heading?`, `label` (hidden text "Express train 522 near Palo Alto"). Position is the map's job; the marker is a presentational element the map layer renders.

### Compass
40px round `surface` button showing a two-tone north arrow (long solid `signal` north half, short hollow `ink-3` south half) rotated by `-bearing`, Doors turn with a reduced-motion twin; tapping resets the map (the live map returns to its starting bearing: north-up, or −40° on an upright phone). Props: `bearing`, `onReset`. `aria-label="North, map turned 40 degrees; reset"`.

### ScaleBar
End-capped line with "10 km" / "500 m" label in 10px `ink-3`; `aria-hidden`.

### ConnectionMark
A station's mark: white with an `ink` ring, and one arc per rail or ferry system a rider can change to there, in that system's colour (a full ring for one; 16° gaps from 12 o'clock for several, in the order given). `express` makes the inner mark larger and heavier. Props: `systems?`, `express?`, `size?` (28), `label?` (hidden text when it stands alone; beside a name it is decorative). `connectionMarkSvg(systems, colors, { express, size })` returns the same drawing as markup with colours given outright, which the map turns into images per theme. Buses never add an arc.

### TrainMark
One train mark, still, for a key: `reported` (crisp dot), `ageing` (the dot in a still halo), `estimated` (smaller, no hard edge), `timetable` (hollow), `picked` (the dot in a ring); `moving` adds the tail; `system` colours it (Caltrain `ink`, others `system-*`). Each state is its own shape. `aria-hidden`; the key says the words. The moving versions are the map's (M4).

### MarkKey
A key: `<section aria-label={title}>` with an `h3` and a list of marks beside their meaning in words (`items: { mark, label, detail? }[]`). The map's pane has one, about freshness for every system ("Train key, every system"); each system's own marks and the station key are in its SystemCard.

### SystemCard
One transit system on the live map's pane, as a card that opens to its own key. The head is one `<button>` (the system's kind on a 32px tile in its colour, its name, a note on its trains, a chevron, `aria-expanded`); beside it, after a 1px rule, its switch (Toggle `hideLabel`, "<name> on the map"), which never opens or pins. Controlled: `state` is `rest`, `peek` or `pinned`, held by `useSystemCards()`: a mouse resting 150 ms (the `rest` token) on a head peeks its key over the cards below (aria-hidden, pointer-events none, the cards below never move), leaving the head ends it, one peeks at a time, so a sweep down the list opens nothing; a click, Enter, Space or tap pins it in the list and the cards below Carry to make room; Escape ends a peek; a peek at the foot of its scroll parent opens upward. The key (`legend`): Service (Caltrain's chips), Lines by name and colour, the train marks, the stop marks (never one list with the trains), and how often the system is asked. `on={false}` hollows the tile and says Off; `missing` greys it and disables the switch; `action` adds "Off screen" and "Show it". Tokens: `system-*`, `ink`, `ink-2`, `ink-3`, `surface`, `surface-2`, `border`, `hairline`, `link`, `shadow-card`, `radius-control`, `target`, `travel-2`, `dur-roll`.

### SystemRow
A transit system as a plain switch row (the live map's pane now uses SystemCard; the Area's chips are this): a swatch in its colour (dashed for ferries), the name and a note on the kit's Toggle, and while it is the only system on a key of its lines in their own colours (`lines`). `disabled` when the week's data has no lines for it. `variant="chip"`: a 44px `<button aria-pressed>` for the phone's row over the map; off, it is outlined and its name struck through.

### PlatformPlan
The Station view's plan: tracks as rows (north to the right) with rails and ties, side and island platforms as labelled slabs, tunnel band with ramp dots, depot/plaza/VTA labels, closed tracks and platforms, and where each end leads. Laid out in pixels (HTML boxes and an SVG rail strip per track), not scaled: crisp from 320 to 720px, no text under 11px, no raster or pattern images. Props: `tracks`, `platforms`, `trains: { number, service, track, direction?, status: "arriving" | "at-platform" | "departing" | "next", note? }[]` ("boarding" and "departed" still accepted as the old names), `banners?: { state, text }[]` (one polite `role="status"` region under the plan, each with the Signal dot; an unchanged banner keeps its node so it is announced once), `closed?`, `closedTracks?`, `landmarks`, `tunnelAt?`, `trackLabels?`, `ends?`. Arriving enters with Arrive (solid), at the platform shows its boarding edge, departing pulls out with Depart's curve, next is a still dashed outline; all in place under reduced motion. The plan is `role="img"` with a full text description. Layout is schematic; the README says so.

## Definition of done, per component

- README first sentence is the summary; it names the tokens it uses and when not to use it.
- preview.html shows every variant and a dark-theme instance (`<div data-theme="dark">` wrapper around a second mount).
- Keyboard: every control reachable and operable; focus ring visible (`--ct-link`, 3px).
- Contrast checked in both themes (axe clean on the preview).
- `pnpm build`, `pnpm check`, `pnpm ds:build` pass; the bundle has no `</script` and takes React from the page.
