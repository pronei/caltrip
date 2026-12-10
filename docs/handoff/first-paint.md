# Handoff — `first-paint` thread

#256, #136, #250 and #226 as one package, in that order (branch `perf/first-paint`). Measured before and after; the figures and how they were taken are at the end.

## Shipped
- **Each page carries only the kit CSS it uses** (#256, #136). Astro picks a page's stylesheets from its module graph *before* tree-shaking, and the `@caltrip/ui` barrel reaches every component, so every page carried the whole kit's CSS: 11–12 render-blocking sheets and ~32 KB of inline styles, the map's included (~22 KB brotli). `apps/web/kit-imports.mjs` (a build-only Vite plugin in `astro.config.mjs`) rewrites the app's named imports from the barrel to the modules that define them, with the barrel's global CSS (`sr.css`, `motion.css`) carried along; forms that would load the whole barrel (`import * as`, default, side-effect, `import()`, `export *`) stop the build. Dev and Vitest still read the barrel (`test/motion-wiring.test.ts` mocks it). Tests: `test/kit-imports.test.ts`. Specs: `docs/adr/0002-island-runtime.md`, `docs/kit.md`.
- **Ride's card and a station's board hydrate at load** (`pages/ride/[train].astro`, `pages/stations/[id].astro`, #256): both are the top of the page on every screen, and `client:visible` made their script wait for the first frame's visibility check. The station page **preloads its schedule file** where script runs (`media="(scripting: enabled)"`), as Plan already did.
- **The alerts count's script is at the end of `<body>`** (`components/AlertsCount.astro`, rendered by `Base.astro`; the badge template stays in `SiteHeader.astro`, #136). Under the header it let the browser paint the header alone and the page a frame later.
- **Now's first script no longer carries the station pickers** (#250): the hero fetches `StationFields` when it is about to draw its empty state (its loading card stays until they arrive; offline without them, the card goes without the form); the desktop card gets its fields drawn by the page (`index.astro`, children of `PlanCardIsland`) and fetches the live ones as it hydrates, handing over what the rider did meanwhile: the focus, swaps (applied to the drawn selects at once, since they are what Show trains sends until then) and a press on From or To unless focus has since moved on (review on #264); if the chunk can't load, the native selects come back (`PlanCardIsland.module.css` › `.native`).
- **The station bar hydrates in place** (#226): `islands/StationFields.tsx` draws the kit's closed fields for readers with script (`ct-js-only`) and the native selects for readers without (`ct-nojs-only`) until hydration, then the closed fields alone. One fields module for Plan's and Timetable's bar and Now's forms (the swap rule, `changeAt`, the saved-trip shortcut); `components/StationBar.tsx` is the card, its line and the no-script submit. The kit's StationPicker is unchanged.
- e2e (`e2e/station-picker.spec.ts`): the bar doesn't move when it hydrates on Plan and Timetable (red on `main`: 0.0076 and 0.0081); a press on the card's From before its fields are live opens the picker; the no-script tests find the selects by role (the closed fields are in the markup, hidden); Plan's picker tests wait for hydration.

## Stubbed or deferred
- **The fonts.** On the pages whose largest paint is an island's (Ride, a station, Alerts, Timetable at night), the two preloaded fonts (Archivo 34.9 KB, Overpass Mono 22.0 KB) are the largest thing ahead of it: in Lighthouse's simulation they hold the page's one connection for about 600 ms before the island's chunks. Subset to ASCII and the punctuation the site uses, they are 20.4 KB and 13.8 KB (the rest of Latin-1 as a second file by `unicode-range`). That changes how the brand's type is delivered and adds a generation step, so it is the owner's call: asked on #256.
- The budget's tolerance (#256, #136): asked on the issues with the evidence; nothing in `lighthouserc.cjs` changed.

## Deviations from the spec
- `docs/screens.md` said `client:load` is for the Now hero only; Ride's card and a station's board (and Alerts, already) use it now. Edited.
- `docs/screens.md` › Desktop said the card's server HTML holds native selects of the same height; it now draws the closed fields (natives without script) and fetches the live ones. Edited, with Now's form and Plan's bar.

## Known bugs and rough edges
- Before an island hydrates its drawn closed fields don't open (Plan, Timetable). On `main` they were native selects whose choice hydration threw away, so nothing was lost that used to work; the card on Now hands an early press over, the bar doesn't (its island is the whole page's).
- A key pressed on the card's drawn fields before they are live (ArrowDown, a letter) isn't handed over; a press is.
- `/plan/?from=millbrae&to=san-jose-diridon` keeps a 0.0003 shift at hydration (a heading in Plan's options, y 140 → 132), on `main` too; not the bar.

## Noticed outside scope
- #263: `/map/`'s first script is 71,980 bytes gzip in the deployed build (with `PUBLIC_LIVE_URL`), over 70 KB; CI's `pnpm check` builds without the live URL (71,447) and doesn't see it. Fixed on `main` since (#267): rebased onto it, this branch's `/map/` is 70,508 bytes in a build with `PUBLIC_LIVE_URL=http://live.test`, and `e2e/script-size.spec.ts` holds the budget on that build.

## Measurements
How: CI's Lighthouse artifacts (`gh run download <run>`, lhr JSON: LCP element, its breakdown, the requests before it); Lighthouse 13.6 with `lighthouserc.cjs`'s settings run locally (5 runs a page) against production and against local builds made as `deploy.yml` makes them (`PUBLIC_LIVE_URL` set) and served over HTTP/2 with brotli and a 70 ms document delay; Lantern's own simulation traces (`LANTERN_DEBUG=1 --save-assets`); a Playwright probe listing every LCP candidate; a CLS probe with #226's repro (390×844, CPU 6×, Tue Dec 1 2026 5:57 PM); full-page screenshots of `main` and the branch compared pixel by pixel (64 pairs: 8 pages, 2 widths, 2 themes, with and without script: identical).

**Before, CI** (Lighthouse CI on five previews of `main`-era commits, runs 47976929499 47979870985 47986438253 48139995872 48142196199; median of 3 per run):

| page | LCP medians (ms) | every run | medians over 2 s | worst CLS |
| --- | --- | --- | --- | --- |
| `/` | 1216, 1364, 1247, 932, 1255 | 932–1896 | 0 of 5 | 0.0015 |
| `/plan/` | 945, 1363, 1385, 1376, 1097 | 915–1417 | 0 of 5 | 0.0080 |
| `/timetable/` | 1258, 955, 1214, 1361, 1109 | 915–1361 | 0 of 5 | 0.0084 |
| `/stations/` | 1221, 1220, 1243, 1226, 1258 | 1027–1265 | 0 of 5 | 0.0000 |
| `/stations/san-jose-diridon/` | 2141, 1979, 2033, 2154, 2041 | 1979–2165 | 4 of 5 | 0.0000 |
| `/ride/526/` | 2055, 1555, 2095, 1570, 2063 | 1534–2314 | 3 of 5 | 0.0379 |
| `/alerts/` | 1988, 1975, 2014, 1989, 2043 | 1872–2129 | 2 of 5 | 0.0000 |

**What each page's largest paint is, and what it waits for** (CI's lhr JSON and Lantern's traces):
- `/`, `/plan/`, `/timetable/` (by day), `/stations/`: server HTML (the hero's "Finding the next train…", Plan's fare line, the timetable's caption, the heading). When it lands in the first frame Lighthouse times it with the first paint (~0.9–1.1 s); when the first frame is the header alone and it lands a frame later, Lighthouse times it against everything loaded by then, fonts and scripts included (+150–450 ms). That switch, and the preview's time to first byte (27–440 ms in these runs), are `/`'s swing.
- `/ride/526/`: the next stop's name, or the "You're at Palo Alto" note, drawn after hydration and the `lib/runs` chunk.
- `/stations/<id>/`: the board's foot ("Live from 511, updated…"), or at night "No northbound trains in the next 90 minutes", drawn after hydration, two chunks, the schedule file and the live service's answer.
- `/alerts/`: the first alert card, after hydration and the live service.
- `/timetable/` at night (no train due in three hours): "No trains from San Francisco to Palo Alto…", after hydration, a chunk and the schedule file. Which element is largest on Ride, a station and Timetable depends on the time of day, so CI's verdict does too.

In Lantern's model the island-painted pages are bound by bytes on one connection: the document (~780 ms with the connection), then the render-blocking CSS, the two preloaded fonts (~600 ms, requested first), the island's chunks, its lazy chunks and data. The live service's connection runs alongside and isn't the bottleneck.

**After, CI** (#264's preview of 6d787ff, median of 3, within the Budgets board): `/` 1.21 s, `/plan/` 1.21, `/timetable/` 0.98, `/stations/` 0.91, `/stations/san-jose-diridon/` 1.96, `/ride/526/` 1.39, `/alerts/` 1.85.

**Locally against Pages** (the same settings, 5 runs a page; production `main` at 00:40 and #264's preview at 02:35 Pacific, 2026-12-09): `/` 1235 → 1230, `/plan/` 1280 → 1006, `/timetable/` 1222 → 1226, `/stations/` 1269 → 952, a station 2096 → 1942, Ride 2050 → 1908 (1461–2073), Alerts 1926 → 1774; FCP about −150 ms on most pages. `/` and `/timetable/` don't move: their largest paint is inside an island, after Astro's bootstrap scripts, where the first frame can still split (#136).

**Local, Lighthouse 13.6 with `lighthouserc.cjs`'s settings, 5 runs a page, builds made as `deploy.yml` makes them, at night Pacific (both)** (absolute values run lower than CI's: local server, no Sentry):

| page | LCP `main` → branch (median, ms) | LCP = FCP | FCP | CLS |
| --- | --- | --- | --- | --- |
| `/` | 933 → 902 | 4 → 5 of 5 | 926 → 902 | 0 → 0 |
| `/plan/` | 933 → 900 | 3 → 4 of 5 | 905 → 900 | 0.0077 → 0.0000 |
| `/timetable/` | 1801 → 901 (time of day: see above) | 0 → 4 of 5 | 977 → 901 | 0.0084 → 0.0001 |
| `/stations/` | 1201 → 783 | 2 → 5 of 5 | 903 → 783 | 0 → 0 |
| `/stations/san-jose-diridon/` | 1828 → 1819 | 0 → 0 | 902 → 789 | 0 → 0 |
| `/ride/526/` | 1365 (bimodal, 1361–1694) → 1298 (1264–1600) | 0 → 0 | 901 → 806 | 0.0032 → 0.0032 |
| `/alerts/` | 1801 → 1688 | 0 → 0 | 901 → 776 | 0 → 0 |

**Render-blocking CSS per page, brotli:** `main` 22.4–23.5 KB in 11–12 sheets plus ~31 KB raw of inline styles on every page (`/map/` 25.9 KB); branch 5.1–11.7 KB in 1–4 sheets (`/` 11.7, `/plan/` 10.4, `/timetable/` 9.1, a station 7.0, Ride 6.8, `/stations/` 5.3, `/alerts/` 5.1, `/map/` 18.1).

**Script per page, gzip** (`pnpm --filter @caltrip/web size --json`, CI's build): `/` 36,098 → 34,175 (−1,923; 32,838 before WP28, so +1,337 against D2's 2 KB); `/plan/` 32,770 → 32,860; `/timetable/` 25,712 → 25,810; `/stations/` 19,001 → 19,019; a station 25,464 → 25,457; Ride 25,798 → 25,739; `/alerts/` 1,228 → 1,228; `/map/` 71,447 → 71,513.

**Layout shift at hydration** (#226's repro: 390×844, CPU 6×, Tue Dec 1 2026 5:57 PM, live service blocked): `/plan/` 0.0076 → 0.0000; `/plan/?from=millbrae&to=san-jose-diridon` 0.0080 → 0.0003 (the Plan heading above, not the bar); `/timetable/` 0.0082 → 0.0001; Now's card at 1440 0 → 0.
