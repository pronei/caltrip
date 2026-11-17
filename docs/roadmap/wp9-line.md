# WP9 The line at a glance, redrawn with a key; the map's zoom switch moves to the bottom

Labels: `screen`, `kit`, `map`, `bug`. Branch: `thread/line-glance` from `main`. Agent: Claude (canvas).

Two things riders can't read today:

1. **"The line at a glance"** on Now (from 960px) is two Cadence strips: San Francisco southbound and San Jose Diridon northbound departures over the next hour as coloured ticks, with no key (`apps/web/src/islands/NowDeskIsland.tsx`, `apps/web/src/pages/index.astro`). It doesn't show the line, and nothing says what a tick or its colour means.
2. **The map's top is crowded and covered.** #83: the site header (`z-index: 10` since #81) paints over the full-screen map and catches clicks meant for the Line/Area/Station switch and the Compass. On a phone the back button, the "Live map" pill and the switch also share one 44px row (`apps/web/src/map/LiveMap.module.css` `.topbar`, `.zoom`).

Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/screens.md` › Now, `docs/map.md`, `docs/kit.md`, and the READMEs of `Cadence`, `Legend`, `TrainMarker` and `SegmentedControl`.

**Depends on:** nothing; start now. Rebase on `main` before the PR. WP11 (alerts) wires alert glyphs into the strip; whichever of the two merges second does that one-line wiring.

## Where `main` is (2026-11-17)

- **Islands run on Preact compat** (#97); the kit still builds and tests on React 18 and 19. Check island behaviour in the built app, not only in kit tests.
- **Script:** `pnpm check` fails any page over 70 KB gzip (`script-size --max 70`). Pages sit at 14–28 KB (`/map` 43); keep each page you touch within 3 KB of its size on `main` and put the before/after table in the PR.
- **Layout shift is fixed and gated** (#105): every page is under 0.05 and Lighthouse CI fails a preview that goes over. Read `docs/handoff/hydration-cls.md` first: what the HTML shows before hydration takes the space of what replaces it (sized placeholders, `main.screen-tall`, `.ct-first-screen`). Anything you add follows that pattern; say your pages' CLS in the PR.
- **Motion:** use the grammar from #92 (Arrive, Depart, Glide, Roll, Signal, Carry; `packages/ui/src/components/motion.css`, `docs/handoff/motion.md`). Figures never fade.
- **Place search shipped** (#102) and SavedTrip carries the service's `stale` flag (#104).
- **The glance's placeholder is 160px** on the Now desk since #105 (two Cadence lines). The strip replaces it: set the placeholder to the strip's final height in the same commit.

## Decisions already made (owner defaults; change them in a comment before you start)

- The glance becomes a **straightened line diagram**, San Francisco to Gilroy, with trains where they are now. The two Cadence strips go.
- The explanation is an **always-visible key plus an info button that opens on click** (and on hover or focus where there is a pointer). Not a hover-only tooltip: phones have no hover.
- The glance stays **desktop-only (from 960px)**, as now. A phone version is out of scope unless it fits the script budget with room to spare; say what it would cost in the handoff.

## You own

- `packages/ui/src/components/LineStrip/**` (new), `packages/ui/src/components/InfoTip/**` (new), `packages/ui/src/components/Cadence/**` (a `legend` slot or prop only), the kit index
- `apps/web/src/islands/NowDeskIsland.tsx` and its CSS, the glance block and its styles in `apps/web/src/pages/index.astro`
- `apps/web/src/islands/PlanIsland.tsx`: the Cadence card's heading row only (add the InfoTip); WP10 owns the rest of the file, and WP13 the query-reading effect
- `apps/web/src/islands/LiveMap.tsx`, `apps/web/src/map/LiveMap.module.css`, `apps/web/src/map/MapPage.astro`; the `.site-header` rules in `apps/web/src/styles/app.css` only as far as #83 needs
- `apps/web/src/lib/line.ts` (new: positions along the line for the strip)
- `docs/screens.md` › Now and Plan, `docs/map.md` › chrome, `docs/kit.md`, `docs/handoff/line-glance.md`

`apps/web/src/map/sheets.tsx` belongs to WP11. Reuse `apps/web/src/map/timetable.ts` and `corridor.ts` by importing them; change them only if a function must be exported.

## Milestones (one commit each, one PR at the end)

1. **Kit: `InfoTip`.** A 44px icon button (`aria-label` from a prop, `aria-expanded`, `aria-controls`) that opens a small panel of rich content. Click or Enter toggles it; Escape and a click outside close it and return focus; with a fine pointer it also opens on hover and focus after a short delay. It never traps focus, never opens on its own, stays inside the viewport, and uses Roll with a reduced-motion twin. React 18 and 19. README (first sentence = summary) and `preview.html` with the `@dsCard` marker.
2. **Kit: `LineStrip`.** The line drawn straight, left = San Francisco, right = Gilroy, stations spaced by distance along the line:
   - Station ticks; Express stops larger, as the map draws them. Terminals and the rider's two stations are named; others are named on hover/focus and in the accessible list.
   - The rider's trip segment is thickened, with a word label ("Your trip").
   - Trains as `TrainMarker`/`TrainChip`-style marks in two lanes: southbound above the line, northbound below, each lane labelled with a word and an arrow. A late train carries its `DelayTag` minutes; a position from the timetable is drawn hollow and a live one solid, and the key says so in words.
   - Optional `alerts` prop: a glyph with a word at affected stations (WP11 feeds it).
   - Everything visual is `aria-hidden`; a visually hidden list says the same thing ("Train 513 southbound, between Millbrae and San Mateo, 4 min late, live from 511"). Each station is a link to its page with a 44px target.
   - Train numbers use the mono face with tabular figures. Positions move with Glide and have a reduced-motion twin. Contrast 4.5:1 in both themes; colour never carries meaning alone.
   - Takes plain props (stations with a 0–1 offset, trains with an offset, direction, service, delay, provenance). No data fetching inside the kit.
3. **Now, desktop.** `NowDeskIsland` replaces the two Cadences with `LineStrip`:
   - Positions come from the timetable estimate the map already computes (`/map/timetable.json`, `map/timetable.ts`), with 511's positions over them when the vehicles stream has them (`withLiveVehicles`). Fetch after hydration, lazily; none of it goes in the page's first script.
   - Heading stays "The line at a glance", with the `InfoTip` beside it and a `Legend` under the strip: Express, Limited, Local marks; "your trip"; "live from 511" against "from the timetable"; "late".
   - LiveDot and Provenance say which positions are live and how old. 511 updates positions every 5 minutes: say that, don't animate trains between fixes as if they were tracked.
   - The scenario build (`PUBLIC_SCENARIO=1`) renders the fixture's vehicles into the HTML, labelled illustrative. Without script: one sentence and a link to the map and the timetable, not an empty box.
   - "Open the live map" link under the strip.
4. **Plan's Cadence gets the same key.** `Cadence` takes a `legend` (or renders one when asked): what a tick is, the three service marks, the now mark. `PlanIsland`'s "Trains to …, next hour" card shows it behind the same `InfoTip`.
5. **Map chrome (closes #83).**
   - The site header no longer covers the map: on map pages the site header is not rendered over the shell, at every width, and nothing but the map's own controls takes clicks there. The map keeps its own back link and title.
   - The Line/Area/Station `SegmentedControl` leaves the top bar and sits at the bottom of the map: on phones just above the sheet (it rides `--sheet-h` with the other floating chrome), from 900px bottom-centre of the map area, clear of the side sheet. ScaleBar, attribution, the basemap note and the Compass move so nothing overlaps at 390×844 with the sheet at peek, half and full, or at 1440×900. Update the camera padding (`--pad-top`, `--pad-bottom`) so the line still fits the frame.
   - It stays plain links (each tier is a page) and keeps working without script. Tab order follows the visual order.
6. **Specs and handoff.**

## Done when

- [ ] A person who has never seen the page can say what each mark on the glance means from the key alone; the InfoTip works with touch, mouse and keyboard.
- [ ] Playwright: at 1440×900 and 390×844 every map control is clickable (no `intercepts pointer events`), and no two controls' boxes intersect in any of the three tiers or sheet heights. Add this as a test, not only screenshots.
- [ ] `/` first script within 3 KB of `main`, `/map` no larger, and CLS on `/` not higher: the strip's box is in the HTML at its final height before hydration. Table in the PR.
- [ ] No invented positions or delays: every train on the strip is from the timetable or 511 and says which; `apps/web/scripts/honest.mjs` clean.
- [ ] `pnpm build && pnpm check && pnpm ds:build` green. Don't republish the Design System.
- [ ] Screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of Now, Plan and the three map tiers at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] `docs/handoff/line-glance.md` from the template.

PR titled "now, map: the line at a glance redrawn with a key; map zoom switch at the bottom", closing this issue and #83.
