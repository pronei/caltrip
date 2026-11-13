# Handoff — `kit` thread

Harvested verbatim from the thread's pull-request descriptions on 2026-10-24. Source material for pass 2; move anything still true into the specs and delete this file at the end of the pass.


## PR #1

First of six stacked kit PRs (Foundations → Trains and time → Content → Navigation and controls → Overlays and feedback → Map). Each PR is one commit, and its base is the previous group's branch, so the diff shows only that group. `thread/kit` always holds the whole stack. Merge them in order; GitHub retargets the next PR to `main` when its base branch is deleted.

### Components
- **RouteMark**: hairline with 31 ticks. `progress` fills ticks in `ink` and animates with Glide (ticks never animate on their own). Also `active` ring, `vertical`, and `labelled` ("Caltrain line, 31 stations"; otherwise `aria-hidden`).
- **LiveDot**: 8px `good` dot with the 1.6s Signal pulse and the text "Live · 8 s ago". After 90 s it turns `late`, reads "Stale · 2 min" and stops pulsing.
- **Skeleton**: `row` / `card` / `time` / `text` shapes plus `count`. `aria-busy` with hidden "Loading"; the shimmer is static under reduced motion.
- **Provenance**: data-source line for schedule / live / illustrative, with optional `detail`. The illustrative copy sits on a `sand` highlight.
- **Icon**: the 20 icons from the spec, 24px grid, 1.8 stroke. `label` gives an accessible name; without it the icon is `aria-hidden`.

### Changes outside the new components (worth a look)
- **Theme scoping (`build-tokens.mjs`)**: dark tokens now also apply to any `[data-theme="dark"]` subtree, not only `:root`. Without this, the `<div data-theme="dark">` mount that every preview needs rendered light.
- **New token `on-signal`**: white in light, near-black in dark. Text on a `signal` fill was `#fff`, which is about 3:1 on the dark-theme red (#ff5a5f) and fails AA. Button, ServiceBadge and TrainChip now use the token.
- **Previews**: Button, ServiceBadge and TrainChip previews gained a dark-theme mount.
- **`src/lib/format.ts`**: shared helpers for clock, age and `cx`.
- **Spec deviation, Skeleton**: the spec said `hairline` → `surface-2`, but that is almost invisible on `canvas`. Bones are `ink` at 8% via `color-mix` instead. Still tokens only.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Each preview was mounted with Playwright at 390px wide, on React 18 (UMD, like the Design canvas) and on React 19, in light and dark page themes. I screenshotted it and ran axe (WCAG 2.2 A/AA): no violations and no console errors or warnings.
- The existing three components were re-checked the same way.


## PR #3

Second of the six stacked kit PRs. The base is `thread/kit-foundations` (#1), so the diff is this group only. Merge it after #1.

### Components
- **TimeDisplay**: `<time>` in tabular mono with a smaller sans meridiem. `hero` (34px) and `md` (16px) sizes; `muted` for departed. GTFS hours past 24 wrap.
- **TrackPill**: "Trk 6". With `changed`, it shows `sand` / `sand-ink` and the old number struck through, plus hidden text "moved from track 2". Renders nothing when there is no track.
- **DelayTag**: "+4" with hidden "minutes late", or a check and "On time". `compact` (check plus hidden text) is for tables. Renders nothing without live data.
- **DepartureRow**: chip or badge, time + delay + track, then "arr. 6:59 PM" or "to …", then "in 25 min". Has `boarding` and `departed` states, written out as well as coloured. With `href` the whole row is a single `<a>`. Minimum height 48px.
- **Cadence**: next-hour tick strip (`aria-hidden`) with a generated label: "every 15 min" or "next 6:20, 6:25, 6:48".
- **Timetable**: a real `<table>` with `<caption>`, `th[scope=col]`, and a `th[scope=row]` holding the TrainChip. Departed rows are in `ink-3`. A 2px `signal` now line draws in with `ct-draw`. The next train is highlighted (40px, hidden ", next train"). There is an optional Track column and a Legend in the `<tfoot>`.
- **Legend**: 16×12 swatches, `aria-hidden` unless `announce`.
- **StopsDisclosure**: a 44px button with `aria-expanded`/`aria-controls` and an `<ol>`. The chevron turns with Doors and the list fades in with no height bounce. The rider's stop gets a `signal` ring and the words "your stop".
- **SavedTrip**: the Now hero, assembled to the spec's anatomy. Also has an optional `source` → Provenance.
- **DayPart**: the morning / midday / evening / late-night eyebrow plus LiveDot.

### Notes
- **Preview data**: values come from the fixture scenario in `docs/data.md` (published weekday times; delays and tracks are illustrative). Each preview with times carries a Provenance line saying so.
- **Button**: now has its own `:focus-visible` ring. Previews and the canvas don't load `base.css`, so before this it showed no ring there.
- **Spec deviations**:
  - **Boarding tint**: the spec gave `#FFF1F1` in light and 12% in dark. I used `color-mix(signal 10%, surface)` in both themes so there is no raw hex.
  - **Meridiem size**: 12px in `md` instead of 14px, so it stays smaller than the 16px time.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Every preview was checked with Playwright at 390px on React 18 and 19, in both themes. Axe (WCAG 2.2 A/AA) found no violations, there were no console errors, and nothing overflows horizontally.
- Keyboard: tabbing reaches every control, and each one shows the 3px `link` focus ring.
- One issue was found and fixed along the way: the Timetable was 412px wide at 390px.


## PR #5

Third of the six stacked kit PRs. The base is `thread/kit-trains-and-time` (#3); merge it after #1 and #3.

### Components
- **AlertCard**: a 10px status mark (`late` / `signal` / `sand` / outlined info). The severity is always written beside it ("Minor delay", "Major disruption", "Planned change", "Information"), so colour never stands alone. Then a 15px/800 title, a 14px `ink-2` body, and a "For you:" impact line on `surface-2`. `affectsYou` adds "Your route ·" and lifts the card. With `href` the whole card is one `<a>` with a chevron.
- **StatusStrip**: one `<a>` to Alerts, at least 44px tall. Contains a status square, the headline, an optional "Elsewhere…" line and a chevron.
- **ConnectionCard**: controlled (`open`, `onToggle`), so the list keeps one card open; the preview shows that with a small stateful list. The header is a real `<button>` inside a heading, with `aria-expanded`/`aria-controls`. Directions are in tabular mono, followed by a note and a deep link.
- **LogoWell**: a 36×28 dashed well with a 9px/800 abbreviation, or `src` for a mark an agency has supplied. No agency logos are drawn anywhere.
- **EmptyState**: RouteMark at 40%, a title, one line of body and an optional action; centred with 32px padding.
- **HeritageLine**: "The oldest continually operating railroad west of the Mississippi, since 1863." under the route mark. No Kerouac quote.

### Notes
- **AlertCard and StatusStrip**: the severity word is my addition to the spec's anatomy, to meet the "colour never alone" rule.
- **Illustrative copy**: the connecting-agency summaries and times, and the alert wording, are illustrative. The previews carry a Provenance line saying so.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Each preview was checked with Playwright at 390px on React 18 and 19, in both themes, with axe WCAG 2.2 A/AA: no violations, no console errors, no horizontal overflow.
- Keyboard: tabbing reaches every link and button, and each shows the focus ring.


## PR #8

Fourth of the six stacked kit PRs. The base is `thread/kit-content` (#5); merge it after #1, #3 and #5.

### Components
- **TabBar**: Now, Plan, Timetable, Stations and Alerts. Each is a real `<a>` inside `<nav aria-label="Main">`, at least 44px, with a 24px icon and a 12px label.
  - The active tab has `aria-current="page"`, `signal-ink` and an 800 label.
  - The Alerts badge is a 16px `signal` pill with `on-signal` text and hidden ", 1 affecting your trips".
  - It is a fixed 72px bottom bar with the safe-area inset (`fixed={false}` in frames), or `orientation="top"` for desktop.
- **SegmentedControl**: two modes.
  - Tabs: `role="tablist"` of `role="tab"` buttons with roving tabindex and Left/Right/Home/End keys.
  - Links: `<nav>` with `aria-current`.
  - Shared: 3px padded `surface-2` track, 38px items with the hit area stretched to 44px, and a thumb that slides with Roll.
- **Toggle**: `<button role="switch" aria-checked>` with a visible label (and optional description) as its name. 44×26 track; when on, the knob shows a tick, so the state doesn't depend on red.
- **Checkbox**: native 18px `<input type="checkbox">` with `accent-color: var(--ct-signal)` inside a 44px `<label>` pill.
- **Search**: `<form role="search">` with a real (visually hidden) `<label>`, a 44px `type="search"` input (16px text), a leading icon, and a clear button that empties the field and returns focus. The browser's own cancel glyph is hidden. Results go in the `results` slot.

### Notes
- **Icon `close`**: new icon for the clear and dismiss buttons in Search, Sheet and Toast. The spec's list had no X.
- **Toggle off track**: uses `ink-3`, not a lighter grey. `border` was 1.4:1 against the surface, below the 3:1 minimum for non-text contrast, and almost invisible in dark.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Playwright at 390px on React 18 and 19, both themes: axe WCAG 2.2 A/AA clean, no console errors, no overflow.
- Keyboard: tabbing reaches every control, each with the focus ring.
- Scripted behaviour checks on both React versions:
  - SegmentedControl: ArrowRight selects and focuses the next tab; End jumps to the last.
  - Toggle and Checkbox: Space toggles.
  - Search: clear empties the field and refocuses it; typing filters the results.


## PR #12

Fifth of the six stacked kit PRs. The base is `thread/kit-navigation-and-controls` (#8); merge it after #1, #3, #5 and #8.

### Components
- **Sheet**: `peek` (148px), `half` or `full` heights on phones, or `side="right"` for a 400px desktop panel. It sits on `surface` with `radius-card` top corners, a 36×4 `border` grab handle and `shadow-sheet`. It opens with Doors (translateY 24px + fade, 220ms, no spring).
  - Focus moves in on open and returns to the opener on close. A peek sheet that is already open on page load does not steal focus.
  - Escape closes the sheet while focus is inside it.
  - `full` is `aria-modal` and keeps Tab inside.
  - A 44px Close button is always present.
  - When the content overflows, the scrolling body becomes focusable so keyboard users can scroll it.
  - `position="absolute"` keeps it inside the map frame.
- **Dialog**: a native `<dialog>` with `showModal()`, so the browser handles the backdrop, inert page, top layer and Escape. Focus returns on close. It has an 18px radius. `modal={false}` renders it open in place without taking focus. The README says the destructive action is never red.
- **Toast**: a permanent `role="status"` region holding a queue of one. It shows for 6 s and pauses while hovered or focused. It is inverse `ink`/`surface`, so it flips in dark. Icon, one line, optional action, and a 44px dismiss. It slides up with Doors, fixed above the TabBar.
- **OfflineBanner**: "Offline · timetable from Tue 20, last live times 5:57 PM" on `sand`, inside a permanent `role="status"` region. It appears with Roll.

### Notes
- **Spec deviation**: the spec said "Escape closes" without scoping it. On modal sheets Escape fires only while focus is inside the sheet. That always holds in practice because a modal sheet traps focus, and it means one Escape can't close several sheets at once.
- **Inline dialogs**: `show()` would pull focus into an inline dialog on render, so inline mode sets the `open` attribute directly.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Playwright at 390px on React 18 and 19, both themes: axe WCAG 2.2 A/AA clean, no console errors, no overflow.
- Keyboard: tabbing reaches every control, each with the focus ring.
- Scripted behaviour checks:
  - Sheet: Close closes; reopening moves focus inside; Escape closes and returns focus to the opener; exactly one `aria-modal` sheet.
  - Dialog: opens as `:modal`; Escape closes and returns focus.
  - Toast: dismiss removes it; a new toast replaces the old one.


## PR #14

Last of the six stacked kit PRs. The base is `thread/kit-overlays-and-feedback` (#12); merge it after #1, #3, #5, #8 and #12.

### Components
- **TrainMarker**: an 8px (`sm`) or 10px (`md`) dot in `signal` / `limited-ink` / `ink-2` with a 1.8px `surface` ring. `heading` draws a notch at the direction of travel. `label` is hidden text ("Express train 522 near Palo Alto"). Positioning stays the map layer's job.
- **Compass**: 40px `surface` disc with the hit area stretched to 44px. A `signal` north arrow is turned against `bearing` with Doors. `aria-label="North, map turned 40 degrees; reset"`, and `onReset` turns the map north-up.
- **ScaleBar**: end-capped line with a "10 km" / "500 m" label in 10px; `aria-hidden`.
- **PlatformPlan**: schematic SVG of the station.
  - Tracks are rows numbered from the top, with north to the right.
  - Platforms are given as `{ after }`: at either edge a platform is a side platform, between two tracks it is an island.
  - Closed platforms are hatched and labelled "closed". The tunnel band has a ramp dot on each platform. Landmarks (depot, plaza, VTA) sit above or below.
  - Train pills are in service colours and placed by status (departed / boarding / arriving), with the status written beside each pill.
  - The SVG is `role="img"` with `<title>` and a generated `<desc>` that spells out the whole plan. The README says the layout is schematic.

### Notes
- **Spec deviation, ScaleBar colour**: it uses `ink-2` instead of `ink-3`, because `ink-3` is 4.4:1 over light `water`.
- **Preview data**: the Diridon preview follows the fixture (153 boarding on track 4, 527 on track 3); the layout, closure and positions are illustrative and labelled as such.

### Verification
- `pnpm build`, `pnpm check` and `pnpm ds:build` all pass.
- Playwright at 390px on React 18 and 19, both themes: axe WCAG 2.2 A/AA clean, no console errors, no overflow. The Compass is keyboard-reachable with the focus ring.
- Final regression over all 37 component previews (the 3 originals and the 34 new ones): 148 of 148 runs pass.

### Design System
Published. This thread couldn't publish it (no claude.ai design-system authorization in a non-interactive session), so a later session did. #34 records the Design System "Caltrip" as published read-only and code-synced: 37 components, namespace `Caltrain`, `"editing": "code"`, last re-synced to `64205f3`. `pnpm ds:build` builds it into `tools/design-system/dist/ds`. Pass 3 kit changes are republished once, by WP6 (`docs/roadmap.md`).

_Corrected on 2026-11-12 by WP3 (#69). The spec deviations above, still to move into `docs/kit.md`, are listed in `docs/handoff/ops-sweep.md` › For docs/kit.md._
