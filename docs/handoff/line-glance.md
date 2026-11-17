# Handoff — `line-glance` thread (WP9, #89, #83)

"The line at a glance" on Now is the line drawn straight, with the trains on it and a key; Plan's Cadence card has the same kind of key behind an info button; the map's zoom switch sits at the bottom, and nothing from the rest of the page covers the map. Screenshots (production build, the rider's clock at about 12:45 PM on a Tuesday, and the scenario's 5:57 PM): [`line-glance/`](line-glance/).

## Shipped
**Kit** (`packages/ui/src/components/`, exported from `src/index.ts`, README and `preview.html` each):
- `InfoTip/`: a 44px info button (`aria-label`, `aria-expanded`, `aria-controls`) that opens a panel of rich content. Click, tap, Enter or Space toggles; Escape and a press outside close and return focus when it was in the panel; with a fine pointer it also opens after 350ms on hover and keyboard focus (a click pins it). Stays 8px inside the viewport (moves sideways, or above the button). Roll (`ct-fade`). The document listeners live for the tip's life and read the open state, so a press straight after opening isn't missed under Preact's deferred effects. Tests: `packages/ui/test/infotip.test.tsx`.
- `LineStrip/`: `LineStrip.tsx` (the strip, `lineWhere`, `trainSentence`), `LineStripKey.tsx` (the key), `height.ts` (`LINE_STRIP_HEIGHT`, 214px, its own module so a page can hold the space without loading the strip). Lanes, stops, trip segment, trains (solid/hollow, TrainChip number, DelayTag), names with dotted leaders, alerts (`alerts` prop: glyph, word, `late-ink` ring), hover names, focus-revealed station links, hidden train list. Positions are percentages; only collisions use a pixel width (measured with a ResizeObserver, `width` until then). Tests: `packages/ui/test/linestrip.test.tsx`.
- `Cadence/`: `legend` prop and `CadenceKey`.

**Now** (`apps/web/src/islands/NowDeskIsland.tsx`, `.module.css`, `apps/web/src/pages/index.astro`, `apps/web/src/lib/line.ts`):
- `lib/line.ts`: `lineStations` (offsets from `mapStations()`' measures, at build time), `stripTrains` (map vehicles → strip trains, words for where, delays, "South County"/"Weekend Local"), and it re-exports `LineStrip` and the four `map/timetable.ts` functions the island needs, so the island loads all of it in one lazy chunk after hydration.
- `NowDeskIsland`: no more Cadences or `glance` prop; takes `line` and `timetableUrl`. After hydration it imports `lib/line` and fetches `/map/timetable.json`; positions are worked out once a minute (`vehiclesAt` at the minute, `withLiveVehicles` with the `vehicles` stream, which it opens only once the timetable is here; delays from `realtime` and the rider's origin's live board). The strip's box is in the HTML at 214px (`.lines`, inline min-height); the footer line under it holds 40px. `GlanceTip` (named export) is the InfoTip with the sentences, so the scenario page can hydrate it alone.
- `index.astro`: scenario renders `LineStrip` with `firstPaint().vehicles` and `delays(fx.realtime)` (labelled "Illustrative (fixture)", Provenance illustrative) and `<GlanceTip client:media>`; production passes `line` and `timetableUrl`, plus a `<NoScript>` card with one sentence and links to `/map` and `/timetable`.
- `map/timetable.ts`: `delays` is exported (nothing else changed).

**Plan** (`apps/web/src/islands/PlanIsland.tsx`, heading row only, and its CSS): an InfoTip with a sentence and `CadenceKey`, `ct-js-only`; the 44px button reaches into the card's padding so the row keeps its height.

**Map** (`apps/web/src/islands/LiveMap.tsx`, `apps/web/src/map/LiveMap.module.css`, `apps/web/src/map/MapPage.astro`, `apps/web/src/map/chrome.ts`):
- `MapPage.astro` hides `.site-header` and `.site-footer` on map pages (`<style is:global>`, only on those pages); `.shell` has `z-index: 1`. Closes #83.
- The SegmentedControl is out of the top bar: centred at the bottom of the map area (`--zoom-left`/`--zoom-right`), riding `--dock-bottom`; ScaleBar and attribution on `--row-bottom`, the basemap note on `--note-bottom`; Compass level with the top bar (phones `top: 12px`). `--pad-top` 76/92px and `--pad-bottom` sheet + 96px / 108px / 76px (≥ 1200px). Station tier's plan clears the control.
- `map/chrome.ts` re-exports Compass and ScaleBar; the island imports it with the controller (neither shows before MapLibre has a camera). `.shell .compass, .shell .scale { position: absolute }`, because their stylesheets now load after the map's and the Compass's `position: relative` would win.
- `apps/web/e2e/map-chrome.spec.ts`, `apps/web/playwright.config.ts`, `@playwright/test` 1.65.1 (devDependency), `pnpm --filter @caltrip/web e2e`. 9 tests, about 12 s. They fail on `main` (header and footer over the map).

**Script, gzip bytes** (`script-size.mjs --json`, `main` at 94d1b37 against this branch; each route's largest):

| route | main | this branch | change |
| --- | --- | --- | --- |
| `/` | 28618 | 31016 | +2398 |
| `/plan/` | 23052 | 24598 | +1546 |
| `/map/`, `/map/<id>/`, `/map/<id>/platforms/` | 44302 | 44383 | +81 |
| `/timetable/` | 22715 | 22815 | +100 |
| `/ride/<n>/` | 22119 | 22211 | +92 |
| `/stations/<id>/` | 22535 | 22618 | +83 |
| `/stations/` | 16538 | 16612 | +74 |
| `/alerts/` | 1228 | 1228 | 0 |

Loaded after hydration on Now (desktop): `lib/line` chunk 3.2 KB, the shared timetable chunk 3.4 KB, `/map/timetable.json` 16.7 KB.

**Layout shift** (Playwright, 4× CPU slowdown, buffered `layout-shift` entries for 4 s after load): `/` 0 at 1440×900, 1100×900 and 390×844, as on `main`; `/plan/` 0.0002–0.0005 (`main` 0.0001–0.0005); `/map/` 0.

## Stubbed or deferred
- **Alerts on the strip.** `LineStrip` takes `alerts`; Now doesn't pass any. WP11 (#91) feeds it: `alerts={…}` on the `<Strip>` in `NowDeskIsland.tsx`, one line, whichever of the two merges second.
- **A phone version** of the glance (decision: desktop only). A phone doesn't download NowDeskIsland today (`client:media`, 960px); a phone glance would make it fetch about 4.6 KB more at hydration (the island's chunk, 3.2 KB, and InfoTip, 1.4 KB) plus the same lazy 3.2 + 3.4 KB and the 16.7 KB timetable file, and a layout of its own: at 360px the strip has about 330px, where most train numbers have no room (at 264px, the 960px desktop column, "Your trip" already has none).

## Deviations from the spec
- **`/map` is 81 B larger, not "no larger".** Now's strip reuses `map/timetable.ts`, which `/map` loads statically (`map/sheets.tsx`, WP11's, imports `formatWhen` and `minutesUntil` from it), so the bundler gives the shared code its own chunk: +740 B on `/map` by itself. Loading the Compass and ScaleBar with MapLibre (`map/chrome.ts`) takes back about 650 B, but moves the kit's `format` helpers into their own chunk, which adds 74–100 B to the other island pages. Tried and dropped: loading `map/timetable` lazily in LiveMap, with and without moving the two helpers to their own module (the bundler merged them back: +835 and +851 B), the header's LiveDot in the lazy chunk (+387 B; the scenario still needs it in the HTML) and the nearest-station helper there (+202 B). Getting to zero needs either `sheets.tsx` to import the helpers from somewhere else (WP11's file) or a chunk rule in `astro.config.mjs`.
- **Station targets.** "Each station is a link to its page with a 44px target": the links (keyboard, screen readers) are 44px tall when they show, on focus; on the strip itself each station's stretch of the line is a 44px-tall pointer target, but between San Francisco and Hillsdale, at 584px, neighbouring stretches are 6–12px wide. Those pointer targets are duplicates outside the tab order inside the hidden drawing, so axe's `target-size` doesn't count them; the station pages are also reachable from the map and the station index.
- **The key under the strip** is `LineStripKey`, not `Legend`: Legend's swatches are boxes, and the strip's marks (solid and hollow dots, the trip bar, "+N", rings) aren't. It reads like Legend (12px `ink-3`). Plan's key likewise is `CadenceKey`.
- **"+N minutes late"** in the key uses "N", not a number: a sample figure there would look like a delay.
- **Sheet heights.** The map's sheet has peek and half; "full" isn't a state the map's sheet has (`LiveMap.tsx` switches peek ↔ half), so the test covers peek and half on phones and the side panel from 900px.
- **The site footer is hidden on map pages too,** beyond #83's header: its HeritageLine painted over the map and took clicks there, and its links were in the tab order while invisible.
- `apps/web/package.json`, `pnpm-lock.yaml`, `.gitignore` (Playwright's output folders) and `apps/web/src/map/chrome.ts` are outside the issue's list of paths; the test and the budget needed them.

`docs/screens.md` (Desktop and the line at a glance, Plan, Script budget), `docs/map.md` (the chrome, Interaction) and `docs/kit.md` (Cadence, InfoTip, LineStrip) were edited to match.

## Known bugs and rough edges
- **The scenario's strip is laid out for 560px.** The scenario page renders the strip into HTML that never hydrates (only its InfoTip does), so train numbers are placed for 560px: at 1100×900 a few touch (`scenario` only; production measures).
- **Crowded stretches drop numbers.** Three trains at San Francisco leave one number off (its mark stays, and the hidden list has it). Two rows per lane is the most the 214px height allows.
- **"Your trip" can lose its label** when the trip is short or the strip narrow (264px at a 960px window): the thick segment and the key carry it.
- **Delays** show only for trains 511 reports at the rider's origin (the station stream Now already has); 511's vehicles stream has positions, not delays.
- InfoTip's preview never opens by itself (it never does); hover or click it in the card.

## Noticed outside scope
- #110: Plan's options axis prints "12:30" and "1:00" on top of each other at 390px (on `main` too; WP10's part of PlanIsland).
- #111: CI doesn't run the new browser test (`ci.yml`).
