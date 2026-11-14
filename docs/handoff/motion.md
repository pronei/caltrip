# Handoff — `motion` thread (WP7, motion grammar)

Branch `thread/motion` from `main` at `aa92571`. Design: `docs/superpowers/specs/2026-11-13-motion-grammar-design.md` (edited to match what was built; changes marked "(as built)").

## Shipped

**Values and runtime (kit)**
- `packages/ui/src/tokens/motion.json`: curves (arrive, depart, glide, roll), lengths (roll 180, doors 220, stop 320, run 600, signal 1600 ms), travel (2, 8, 16, 24 px), the braking constants and the depart ratio. `pnpm tokens` writes `--ct-ease-*`, `--ct-dur-*`, `--ct-travel-*` into `tokens.css`; `--ct-ease-doors` is now an alias of `--ct-ease-arrive`. Nothing went into `tokens.json`.
- `packages/ui/src/lib/motion/`: `values.ts`, `curve.ts`, `brake.ts` (`brake`, `brakeZoom`), `move.ts` (`move` with retargeting, `tick` haptics), `clock.ts` (`beat`, `onMinute`), `carry.ts` (`carry`, FLIP by layout offsets), `hooks.ts` (`useCarry`, `CarryItem`, `usePresence`, `useRoll`), all exported from `@caltrip/ui`.
- `packages/ui/src/components/motion.css`: `ct-arrive`, `ct-arrive-solid`, `ct-depart`, `ct-fade`, `ct-draw`, `ct-signal`, `ct-shimmer`, `ct-stagger`, each with a reduced-motion twin. `base.css` imports it, which is how the app loads it.

**Components (kit)**: Sheet, Dialog, Toast, ConnectionCard and StopsDisclosure leave with Depart and are inert while they go; Sheet ticks when it lands; LiveDot pulses on the one clock; DepartureRow has nearing-departure phases (`data-phase`), a `direction` prop and `data-vt` parts; TrainChip has a `signal` ring (1.4×); DelayTag and TimeDisplay roll their figures; ConnectionCard times Arrive solid and staggered; Skeleton and Timetable use the shared keyframes. READMEs and previews updated.

**App**: `apps/web/src/lib/live.ts` (`useNow` subscribes to `onMinute` on the real clock only), `apps/web/src/islands/Row.tsx` and the board, desk and Plan lists (rows glide), `RideIsland` (a double tick on a live delay change), `apps/web/src/styles/app.css` (pages Depart and Arrive; chip, time and station carry across), `apps/web/src/layouts/Base.astro` (the `/*vt*/` click script), `apps/web/src/map/motion.ts` (`snapMs` by zoom distance, `panMs` by pan distance), `apps/web/scripts/motion-css.mjs` (in `pnpm check`: every page must load the keyframes).

**Documentation and checks (this PR's last part)**
- The Motion card: `packages/ui/src/motion/preview.html` (Foundations, height 560), plain DOM over `window.Caltrain`: the four verbs with their curves and lengths (Roll shown as a toggle and its colour changing in place); braking distance (40, 200, 600 px at 209, 318, 463 ms, computed with `brake()`); retargeting (a delay that changes twice 90 ms apart) and one clock (two Signal dots mounted 700 ms apart that pulse together); a carry of two illustrative legs into a detail layout with a connector drawing. Every changing value is labelled illustrative; the wells are dashed with no agency marks.
- `apps/web/scripts/script-growth.mjs <baseline.json> <current.json> [--max 3072]`: the budget gate (exit 1 over the cap, 2 on unreadable input).
- Specs: `docs/kit.md` (the grammar, a runtime entry, a TrainChip entry, each changed component), `docs/map.md` (snaps and the leash recentre), `docs/screens.md` (a Motion section: where each moment appears), `CLAUDE.md` (the Motion line), JSDoc on `usePresence`, `useRoll`, `move` and `carry`.

### Script growth (gzip bytes, `script-size.mjs --json` against `docs/handoff/motion/script-baseline.json`, cap 3072)

| route | pages | largest growth at | gzip before | gzip after | growth |
|---|---|---|---|---|---|
| `/` | 1 | | 86736 | 89562 | +2826 |
| `/stations/<id>/` | 31 | `/stations/22nd-street/` | 80743 | 83456 | +2713 |
| `/map/<id>/` | 30 | `/map/22nd-street/` | 102648 | 105186 | +2538 |
| `/map/<id>/platforms/` | 30 | `/map/22nd-street/platforms/` | 102648 | 105186 | +2538 |
| `/map/` | 1 | | 102648 | 105186 | +2538 |
| `/ride/<n>/` | 185 | `/ride/101/` | 80608 | 83009 | +2401 |
| `/plan/` | 1 | | 81118 | 83475 | +2357 |
| `/timetable/` | 1 | | 81300 | 83542 | +2242 |
| `/stations/` | 1 | | 74668 | 74819 | +151 |
| `/alerts/` | 1 | | 1092 | 1237 | +145 |

Gate exit 0. The figures are from the final build (Task 12a). Every island page moved by about 33 B between the measurement after the view-transition task (Task 10, `/` +2793) and this one, with no traced cause; the map task, which made the map import `brake` and measured only `/map/`, came between. Pages were already over WP5's 70 KB target before this package; WP5 measures after it.

### Verification (2026-11-13)

- `pnpm build && pnpm check && pnpm ds:build`: green. data 71/71, ui 129/129, web 99/99 tests, `astro check` 0 errors, honest clean on 389 files (282 pages), motion-css: 282 pages load the keyframes. Run on Node v24.22.2 (`.nvmrc` says 26; pnpm warns about the engine). Nothing was run on Node 26.
- Built site (`pnpm --filter @caltrip/web preview`, :4321) with Playwright (playwright-core driving Chromium 156) and `@axe-core/playwright` (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa), both installed in a scratch folder outside the repo: Now `/`, `/stations/palo-alto/`, `/plan/`, `/ride/101/`, `/map/`, `/map/palo-alto/`, `/map/palo-alto/platforms/` at 390×844 and 1440×900, light and dark: 28 runs, 0 axe violations, 0 console errors, Archivo loaded on every one. Screenshots after every finite animation finished: `docs/handoff/motion/<page>-<width>-<theme>.jpg`.
- Reduced motion at 390×844: `document.getAnimations().length` is 0 after load on all seven pages.
- Plan, "Fastest only" (clock fixed at Monday 2026-11-16 7:30 AM Pacific, because at the evening run time every option was a Local): the Express and Limited rows that stay glide, first keyframes `translate(0px, 99px)` and `translate(0px, 198px)`.
- Ride `/ride/101/`: the Stops card's first row (with the carried time's extra span) measures like the next two: 52 px tall, time 270 px from the left and 15 px from the top in each. `docs/handoff/motion/ride-stops-390-light.png`.
- Tap through: a Palo Alto board row to `/ride/165` and the stations list to `/stations/san-francisco`: `pagereveal` saw a non-null `viewTransition` both times.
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
5. On a Ride page the carried `time` lands on the first stop in the Stops card, not the hero time, which is not in the page's HTML before hydration.
6. A leaving modal dialog is inert, so focus rests on `<body>` for about 165 ms before it returns to the opener.
7. The boarding ring shows in the last two minutes and while boarding, so it can sit beside "in 1 min"; it scales to 1.4×, not the live dot's 2.75×.
8. `carry` measures layout offsets for the same element (immune to scroll and to its own in-flight transform) and document position only for a different element under the same key.
9. The app loads `motion.css` through `base.css`: the kit entry's bare CSS import is tree-shaken away in the app build. CSS-driven motion was missing from built pages until this was found; `apps/web/scripts/motion-css.mjs` now guards it.
10. Existing motion changed feel: the Doors curve is now the Arrive curve; disclosure fades went from 220 to 180 ms; the Timetable now line draws in 600 ms on Glide (was 800 ms); map snaps use Arrive.
11. A size pass on the runtime and its call sites was needed to stay under the 3 KB cap; final growth is in the table above.
12. A rolling figure (`useRoll`) travels on the Arrive curve over `brake(8)` = 180 ms; the Roll curve is used for colour, toggles and hovers.

## Known bugs and rough edges

- Plan's "Fastest only" measures the old layout by flipping the checkbox's DOM `checked` for one synchronous read; it works with React's controlled input and is commented, but it is a trick.
- On a station board, rows in the hidden direction keep their old carry records, so switching direction tabs after departures can glide rows.
- The click script clears a destination's static `view-transition-name`; a cancelled navigation or a bfcache return loses one carry.
- The Dialog's `::backdrop` does not leave with the dialog (it stays at 40% and then vanishes).
- No issue numbers: this thread does not open issues; the owner decides which become issues.

## Noticed outside scope

- On the map pages the site header and the TabBar sit over the map's own top bar at 390 px (the Caltrip mark over "Live map", the language button over Area/Station; `docs/handoff/motion/map-*-390-*.jpg`). Likely cause, read from the CSS and not bisected: `.site-header { position: relative; z-index: 10 }` in `apps/web/src/styles/app.css` from `5e51d8a` (on `main` before this package) lifts the header above the fixed map frame, which has no z-index. Not changed here; for the screens or map owner.
