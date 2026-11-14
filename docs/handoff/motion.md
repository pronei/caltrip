# Handoff — `motion` thread (WP7, motion grammar)

Branch `thread/motion` from `main` at `aa92571`. Design: `docs/superpowers/specs/2026-11-13-motion-grammar-design.md` (edited to match what was built; changes marked "(as built)").

## Shipped

**Values and runtime (kit)**
- `packages/ui/src/tokens/motion.json`: curves (arrive, depart, glide, roll), lengths (roll 180, doors 220, stop 320, run 600, signal 1600 ms), travel (2, 8, 16, 24 px), the braking constants and the depart ratio. `pnpm tokens` writes `--ct-ease-*`, `--ct-dur-*`, `--ct-travel-*` into `tokens.css`; `--ct-ease-doors` is now an alias of `--ct-ease-arrive`. Nothing went into `tokens.json`.
- `packages/ui/src/lib/motion/`: `values.ts`, `curve.ts`, `brake.ts` (`brake`, `brakeZoom`), `move.ts` (`move` with retargeting, `tick` haptics), `clock.ts` (`beat`, `onMinute`), `carry.ts` (`carry`, FLIP by layout offsets), `hooks.ts` (`useCarry`, `CarryItem`, `usePresence`, `useRoll`), all exported from `@caltrip/ui`.
- `packages/ui/src/components/motion.css`: `ct-arrive`, `ct-arrive-solid`, `ct-depart`, `ct-fade`, `ct-draw`, `ct-signal`, `ct-shimmer`, `ct-stagger`, each with a reduced-motion twin. `base.css` imports it, which is how the app loads it.

**Components (kit)**: Sheet, Dialog, Toast, ConnectionCard and StopsDisclosure leave with Depart and are inert while they go; Sheet ticks when it lands; LiveDot pulses on the one clock; DepartureRow has nearing-departure phases (`data-phase`), a `direction` prop and `data-vt` parts; TrainChip has a `signal` ring (1.4×); DelayTag and TimeDisplay roll their figures; ConnectionCard times Arrive solid and staggered; Skeleton and Timetable use the shared keyframes. READMEs and previews updated.

**App**: `apps/web/src/lib/live.ts` (`useNow` subscribes to `onMinute` on the real clock only), `apps/web/src/islands/Row.tsx` and the board, desk and Plan lists (rows glide), `RideIsland` (a double tick on a live delay change), `apps/web/src/styles/app.css` (pages Depart and Arrive; the chip and the station name carry across; the time does not), `apps/web/src/layouts/Base.astro` (the `/*vt*/` click script), `apps/web/src/map/motion.ts` (`snapMs` by zoom distance, `panMs` by pan distance), `apps/web/scripts/motion-css.mjs` (in `pnpm check`: every page must load the keyframes, and it fails when it checked no page; a missing `dist/` skips).

**Documentation and checks (this PR's last part)**
- The Motion card: `packages/ui/src/motion/preview.html` (Foundations, height 560), plain DOM over `window.Caltrain`: the four verbs with their curves and lengths (Roll shown as a toggle and its colour changing in place); braking distance (40, 200, 600 px at 209, 318, 463 ms, computed with `brake()`); retargeting (a delay that changes twice 90 ms apart) and one clock (two Signal dots mounted 700 ms apart that pulse together); a carry of two illustrative legs into a detail layout with a connector drawing. Every changing value is labelled illustrative; the wells are dashed with no agency marks.
- `apps/web/scripts/script-growth.mjs <baseline.json> <current.json> [--max 3072]`: the budget gate (exit 1 over the cap, 2 on unreadable input).
- Specs: `docs/kit.md` (the grammar, a runtime entry, a TrainChip entry, each changed component), `docs/map.md` (snaps and the leash recentre), `docs/screens.md` (a Motion section: where each moment appears), `CLAUDE.md` (the Motion line), JSDoc on `usePresence`, `useRoll`, `move` and `carry`.

### Script growth (gzip bytes, `script-size.mjs --json` against `docs/handoff/motion/script-baseline.json`, cap 3072)

| route | pages | largest growth at | gzip before | gzip after | growth |
|---|---|---|---|---|---|
| `/` | 1 | | 86736 | 89560 | +2824 |
| `/stations/<id>/` | 31 | `/stations/22nd-street/` | 80743 | 83452 | +2709 |
| `/map/<id>/` | 30 | `/map/22nd-street/` | 102648 | 105188 | +2540 |
| `/map/<id>/platforms/` | 30 | `/map/22nd-street/platforms/` | 102648 | 105188 | +2540 |
| `/map/` | 1 | | 102648 | 105188 | +2540 |
| `/ride/<n>/` | 185 | `/ride/101/` | 80608 | 82996 | +2388 |
| `/plan/` | 1 | | 81118 | 83485 | +2367 |
| `/timetable/` | 1 | | 81300 | 83553 | +2253 |
| `/stations/` | 1 | | 74668 | 74819 | +151 |
| `/alerts/` | 1 | | 1092 | 1237 | +145 |

Gate exit 0. The figures are from the build after the final fix wave (the review's F1 to F6); before it, `/` was +2826. Every island page moved by about 33 B between the measurement after the view-transition task (Task 10, `/` +2793) and this one, with no traced cause; the map task, which made the map import `brake` and measured only `/map/`, came between. Pages were already over WP5's 70 KB target before this package; WP5 measures after it.

### Verification (2026-11-13)

- `pnpm build && pnpm check && pnpm ds:build`: green. data 71/71, ui 129/129, web 99/99 tests, `astro check` 0 errors, honest clean on 389 files (282 pages), motion-css: 282 pages load the keyframes. Run on Node v24.22.2 (`.nvmrc` says 26; pnpm warns about the engine). Nothing was run on Node 26.
- Built site (`pnpm --filter @caltrip/web preview`, :4321) with Playwright (playwright-core driving Chromium 156) and `@axe-core/playwright` (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa), both installed in a scratch folder outside the repo: Now `/`, `/stations/palo-alto/`, `/plan/`, `/ride/101/`, `/map/`, `/map/palo-alto/`, `/map/palo-alto/platforms/` at 390×844 and 1440×900, light and dark: 28 runs, 0 axe violations, 0 console errors, Archivo loaded on every one. Screenshots after every finite animation finished: `docs/handoff/motion/<page>-<width>-<theme>.jpg`.
- Reduced motion at 390×844: `document.getAnimations().length` is 0 after load on all seven pages.
- Plan, "Fastest only" (clock fixed at Monday 2026-11-16 7:30 AM Pacific, because at the evening run time every option was a Local): the Express and Limited rows that stay glide, first keyframes `translate(0px, 99px)` and `translate(0px, 198px)`.
- Ride `/ride/101/` (before the time carry was removed): the Stops card's first row, which then held the carried time's extra span, measured like the next two. `docs/handoff/motion/ride-stops-390-light.png`. The span is gone now.

**Final fix wave (the whole-branch review, F1 to F6), same harness, 2026-11-13:**
- `pnpm build && pnpm check && pnpm ds:build` green: data 71/71, ui 133/133, web 107/107, `astro check` 0 errors, honest clean (389 files, 282 pages), motion-css 282 pages. Gate exit 0 (table above).
- Now, station (`/stations/palo-alto/`), Plan and Ride at 390×844 and 1440×900, light and dark: 16 runs, 0 axe violations, 0 console errors, Archivo loaded. Now screenshots retaken (`now-*.jpg`); in "The line at a glance" the station names compute to 800 weight, 16px, `ink`, and the direction words to 400, 13px, `ink-3`.
- Reduced motion at 390×844: `document.getAnimations().length` is 0 after load on Now, the Palo Alto board and Plan.
- Tap through, with a `pagereveal` listener that waits for `viewTransition.ready` and lists `document.getAnimations()` pseudo-elements: a Palo Alto board row → `/ride/167`, a Plan option → `/ride/408` (clock fixed at Monday 7:30 AM Pacific), the stations list → `/stations/san-francisco`, the desk's glance (1440) → `/stations/san-francisco`. Each had a view transition; the Ride taps had `::view-transition-group(chip)`, the station taps `::view-transition-group(station)`, and none had a `(time)` group. Named boxes (width × height): board chip 58 × 24 and Plan's train number 29.6 × 20 → the Ride page's "Train N" 77.6 × 17 (was the full-width row); station link 109 × 17 and glance name 114.3 × 17 → the station heading 224.4 × 40 (was the full content width).
- Plan, "Fastest only" ticked, a second option's `<details>` opened, unticked: the two rows that moved glide from where they visibly were (first keyframes `translate(0px, -99px)` and `translate(0px, -198px)`, displacement -99 and -198 px); the Limited row that did not move and the two Local rows that reappeared have no running animation. Every row's `offsetParent` is the `<ol>`.
- `motion-css.mjs` on a folder with the real stylesheets and no pages: exit 1 ("nothing was checked"); on a missing folder: exit 0 (skipped); on `dist`: exit 0.
- Labelled scenario (`PUBLIC_SCENARIO=1` build into a scratch folder, served statically): the Diridon northbound board's 153 row is `data-phase="boarding"` with a running `ct-signal` ring: `docs/handoff/motion/scenario-board-boarding-390-light.png` (illustrative track and boarding values, from the fixture).
- Motion card: mounted from its source path against the built `tokens.css`, `components/bundle.css` and `components/bundle.js` with React 18 UMD, at 390 px in light and dark page schemes (the card itself shows a light and a dark panel). All eight Replay buttons start animations; no console errors (only a favicon 404 from the harness); no horizontal overflow; axe clean; the second delay change starts mid-roll (`matrix(1, 0, 0, 1, 0, 3.07)`), both Signal dots have `startTime` 0, carried figures stay at opacity 1 and the connector runs `ct-draw`. Reduced motion: no animations at load, no transform animation during any Replay, every block, figure and dot visible. Screenshots `docs/handoff/motion/card-390-*.png`. With no React the kit bundle does not load (it needs `window.React`), so the card shows a one-line notice instead.

### Illustrative

Everything that changes in the Motion card (delays, times, train and line numbers, tracks, bays, agencies A and B). In the app nothing new is illustrative: the scenario screenshot uses the existing labelled fixture.

## Stubbed or deferred

- **Pending, Task 12b (waiting on the owner):** the producer step in `tools/design-system/build-ds.mjs` that copies `packages/ui/src/motion/` into the Design System, and the Motion section in `packages/ui/BRAND.md`. Another session has uncommitted logo work in both files. The PR is also pending.
- **The Motion card without React:** the card itself is plain DOM, but the kit bundle (`components/bundle.js`) needs `window.React` from the page to load; without it `window.Caltrain` is missing and the card shows a one-line notice instead of its demos. The Design canvas loads React 18 UMD, so it runs there. Unblocked by a bundle that can load the runtime without React (a build-ds.mjs decision).
- **Haptic on a track change:** not built; the live trip view carries no track (`TripStopView` has none; GTFS-Realtime has none). A delay change ticks. Unblocked by a live track source.
- **The struck scheduled time beside a live one:** deferred; no screen shows a scheduled and a live time side by side. Unblocked by a screen that does.
- **Map: the selected train or station holding its place through a snap:** not built. Chips are train chips only, nothing tracks a selected train, station names are map labels, and chips are not placed while the camera moves. Delivered instead: snap length by zoom distance and the leash recentre by pan distance, both on Arrive; chips return with Roll. Needs selection state on the map first.
- **Not verified:** haptics on a real Android device; anything on Node 26; the Motion card inside the published Design System (WP6 publishes once; if a preview-only folder is not listed as a card there, the fallback is a small specimen component); the leash recentre in a browser.

## Deviations from the spec

1. Track-change haptic not built (above).
2. Struck scheduled time deferred (above).
3. Map selected-item hold not built (above).
4. ConnectionCard times Arrive with a travel-only `ct-arrive-solid`, staggered: figures never fade.
5. The time is not carried between pages. It was built (onto the Ride page's first stop, since the hero time is not in the HTML before hydration), but that stop is the saved pair's first station or the train's first stop, so a row tapped on any other board cross-faded into a different time. The chip lands on the Ride page's "Train N" and the station name on a heading that hugs its text.
6. A leaving modal dialog is inert, so focus rests on `<body>` for about 165 ms before it returns to the opener.
7. The boarding ring shows in the last two minutes and while boarding, so it can sit beside "in 1 min"; it scales to 1.4×, not the live dot's 2.75×.
8. `carry` measures layout offsets for the same element (immune to scroll and to its own in-flight transform) and document position only for a different element under the same key.
9. The app loads `motion.css` through `base.css`: the kit entry's bare CSS import is tree-shaken away in the app build. CSS-driven motion was missing from built pages until this was found; `apps/web/scripts/motion-css.mjs` now guards it.
10. Existing motion changed feel: the Doors curve is now the Arrive curve; disclosure fades went from 220 to 180 ms; the Timetable now line draws in 600 ms on Glide (was 800 ms); map snaps use Arrive; the Ride page's marker and progress line move in 600 ms (were 1 s, `RideIsland.module.css`); the Dialog travels 16px (was 12px) and the OfflineBanner 8px (was 6px).
11. A size pass on the runtime and its call sites was needed to stay under the 3 KB cap; final growth is in the table above.
12. A rolling figure (`useRoll`) travels on the Arrive curve over `brake(8)` = 180 ms; the Roll curve is used for colour, toggles and hovers.
13. The shared minute does not drive the board and desk countdowns. `useNow` ticks on `onMinute`, but the boards and the desk round the time left to the nearest minute (WP4's `lib/board.ts`), so their figures change at the half minute, on the 15 s tick (every row of one island in the same commit). The hero's "Leaves in" (minute index) and the Timetable now line do land on the tick. See the open decision below.
14. Under reduced motion a carry is instant (`carry` records and does not animate), not a fade of up to 180 ms: a fade from 0 blinked whole rows of figures.
15. List rows that appear or leave (Plan's Local rows, departed rows falling off a board) neither Arrive nor Depart; they appear or vanish at once while the rows that stay glide.

## Open decisions for the owner

- **Counting board and desk minutes by minute index**, as the hero does. It would put every countdown on the shared tick and make the hero and the desk agree; today they can differ by one for half of each minute (the Now screenshots show it: the hero's "Leaves in 28 min" beside the desk's "in 27 min" for the same train). It changes what riders read, and WP4's convention is pinned by `lib/board.ts`'s tests, so it was not changed here.

## For the PR description

- Commit `496b7ed`'s subject says the selected chip stays through the snap; that was not built (see "Stubbed or deferred").
- This package also changed `apps/web/src/lib/live.ts`, `apps/web/scripts`, `apps/web/test` and `apps/web/package.json`, which the plan names but the brief's "You own" list does not.
- The final build and measurements ran in a checkout that also held another session's uncommitted `packages/ui/package.json` and `tools/design-system/build-ds.mjs`, so the PR's CI is the first verification of the committed tree alone.

## Known bugs and rough edges

- Plan's "Fastest only" measures the old layout by flipping the checkbox's DOM `checked` for one synchronous read; it works with React's controlled input and is commented, but it is a trick.
- The click script clears a destination's static `view-transition-name`; a cancelled navigation or a bfcache return loses one carry.
- The Dialog's `::backdrop` does not leave with the dialog (it stays at 40% and then vanishes).
- `Dialog` (no app screen uses it yet): Escape closes it with no Depart, and reopening it while it leaves does not move focus back in.
- `ConnectionCard` accordion: the closing panel holds its space for 165 ms while it Departs, so the tapped card jumps after the tap (scenario build only, where connections show).
- The Now hero's times roll when the hero moves on to the next train (the figure changes, so `useRoll` rolls it).
- Static destination names (`chip` on a Ride page, `station` on a station page) also take part when leaving those pages for anywhere else, as a separate fade (`::view-transition-old(station)` when a station board row is tapped into a Ride page).
- The site header overlapping the map's top bar at 390 px predates this package (`5e51d8a` on `main`); see below.
- No issue numbers: this thread does not open issues; the owner decides which become issues.

## Noticed outside scope

- Cross-document view transitions are skipped (`pagereveal` sees no `viewTransition`) when the service worker serves the next page and that page links a stylesheet the browser has not loaded yet. Found in this pass: one more rule in the station page's `<style>` pushed its scoped CSS to 4151 bytes, past Astro's 4 KB inline limit, so it became a new external sheet, and every tap into a station page lost its transition in Chromium (3 of 3 runs; 3 of 3 with transitions once the rule was moved into the heading's `style` attribute; with service workers blocked the transition ran either way). `/plan/` → `/timetable` loses its transition the same way on the branch's earlier commit too. Not investigated further (`src/pages/sw.js.ts` is the offline package's); any page whose scoped CSS grows past 4 KB will lose its incoming transitions until this is understood. The station page's scoped CSS now sits a few dozen bytes under that limit; `apps/web/scripts/motion-css.mjs` (part of `pnpm check`) fails if a built station page links a stylesheet the home page does not, and a comment above the page's `<style>` block says why.

- On the map pages the site header and the TabBar sit over the map's own top bar at 390 px (the Caltrip mark over "Live map", the language button over Area/Station; `docs/handoff/motion/map-*-390-*.jpg`). Likely cause, read from the CSS and not bisected: `.site-header { position: relative; z-index: 10 }` in `apps/web/src/styles/app.css` from `5e51d8a` (on `main` before this package) lifts the header above the fixed map frame, which has no z-index. Not changed here; for the screens or map owner.
