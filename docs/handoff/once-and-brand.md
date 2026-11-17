# Handoff — `once-and-brand` thread (WP14, #108)

Each fact once per screen, and the generated Caltrip mark in the app: header, Now's footer, favicon, touch and manifest icons, social image. Also closes #110, #114, #119 and #120. Screenshots (schedule-only build, clock fixed at Thursday, November 19, 2026, 5:57 PM, after hydration): [`once-and-brand/`](once-and-brand/).

## Shipped
- **Now** (`pages/index.astro`, `islands/SavedTripIsland.tsx`). From 960px the hero drops "Also leaving" (`alsoLeavingClassName` on the kit SavedTrip, hidden in `SavedTripIsland.module.css`); the board beside it lists those trains with their destinations. At 1440×900 the next departures appear once each in the board and the hero train once in the hero ([before](once-and-brand/now-1440-before.png), [after](once-and-brand/now-1440-after.png)). The tip (`lib/hero.ts` `tipFor`, `test/tip.test.ts`) shows only for a later train that arrives first, or the hero late or cancelled; otherwise nothing, and nothing reserved. "From Caltrain" is gone.
- **Footer** (`components/SiteFooter.astro`, `layouts/Base.astro`). Full on Now (the full logo, HeritageLine, the caltrain.com link, the disclaimer); one line elsewhere; none on the map, where Base renders no header or footer. The map's top bar no longer repeats the sheet's unofficial line (`islands/LiveMap.tsx`, `map/LiveMap.module.css`).
- **Station** (`pages/stations/[id].astro`). A fact card only with data, no section without; production has none, so Connections moves up ([before](once-and-brand/station-1440-before.png), [after](once-and-brand/station-1440-after.png)). ParkMobile removed (unsourced, row in `docs/facts.md`), Clipper removed (Plan's fare line). Stanford reads "No regular service" in the station list (`islands/StationSearchIsland.tsx`, [crop](once-and-brand/stations-390-stanford.png)).
- **Header** (`components/SiteHeader.astro`, `styles/app.css`). The kit's CT icon as a 28px `<picture>` (light and dark files, [light](once-and-brand/header-light.png), [dark](once-and-brand/header-dark.png)), imported from `packages/ui/src/brand` with `?url` so the build hashes it; the CSS-drawn mark and the EN language control are gone.
- **Icons and sharing** (`scripts/build-icons.mjs`, `scripts/icons.lock.json`, `public/`). favicon.svg, apple-touch-icon.png (180), icon-192/512.png, site.webmanifest, og.png (1200×630). `pnpm check` runs `build-icons.mjs --check`: it hashes the sources (the kit's icon and logo SVGs, tokens.json, the Archivo file, the script) and the outputs against the lock file. Regenerate with `pnpm --filter @caltrip/web icons`.
- **Ride at desktop** (`islands/RideIsland.module.css`). The panel spans the left column, `position: sticky`; stops, alerts and the source line on the right ([after](once-and-brand/ride-1440-after.png)).
- **The check** (`scripts/once.mjs`, `test/once.test.ts`), in `pnpm check`. See `docs/screens.md` › One fact once for what it checks.
- **#114** (`islands/NowDeskIsland.tsx`, `SavedTripIsland.tsx`). The board's LiveDot shares the "All departures" row; under the hero, status, tip and source line come in the order they can arrive, and the source line shows only for a replay or the device's last copy. Dev server + `pnpm live:dev` (replay), 4× CPU, 1440×900: CLS 0.012 → 0.001–0.003.
- **#119** (kit AlertCard `label`, `lib/alerts.ts` `alertTopic`, `lib/hero.ts` `routeStatus`). The replay's San Mateo elevator alert reads ELEVATOR on `/alerts/`; Now's strip leaves such alerts out of its colour and names them when alone.
- **#120** (`lib/positions.ts`, `test/positions.test.ts`). One sentence for the map and Now; "about every 5 minutes" on both.
- **#110** (`islands/PlanIsland.tsx`). An axis label within 6px of the last one shown is hidden, measured as drawn.

Verification (this machine, Node 24.22.2): `pnpm build && pnpm check` green, `pnpm ds:build` green, map e2e 9/9. Playwright + `@axe-core/playwright` 4.14 (WCAG 2.0/2.1/2.2 A and AA tags) on Now, Plan, Stations, Palo Alto and Ride 526 at 390×844 and 1440×900, light and dark: 0 violations, Archivo loaded on all 20 ([report](once-and-brand/axe-and-cls.json)).

## Stubbed or deferred
- Nothing.

## Deviations from the spec
- **Commit order.** The four small fixes are committed before milestone 8 (specs and handoff), so the docs commit describes the fixes too.
- **Ride: alerts and source line moved to the right column from 960px.** The brief asks only for a sticky summary card. A sticky element can't move past its own grid area, and left-column items under it would be covered as it sticks, so the card spans the whole left column and what used to sit under it now sits under the stops, the phone's order.
- **The social image's words are set by Chromium, not sharp.** sharp's text goes through the system's fonts (CoreText on macOS; fontconfig elsewhere doesn't read the woff2 files), so it can't set Archivo. `build-icons.mjs` uses the Chromium that `@playwright/test` (already a dev dependency) brings for that one image; no new dependency. The check needs neither.
- **`og:image` points at production** (`https://caltrip.pages.dev/og.png`), because link previews need an absolute URL and the build has no site URL. Previews share production's image.
- **Now's full footer carries the full logo** (160px, its own ground), reading the brief's "the full logo is for the social image and the home footer" as a placement.
- **#110** didn't reproduce at 390px on this machine with the issue's moment (labels 16px apart); it does at 320px (2px apart). The fix measures what is drawn, so it covers both.

## Known bugs and rough edges
- **once.mjs can't see hydrated content.** In the schedule-only build the Now hero, the boards and Plan's options render after hydration, so the time count there has little to read; the banned phrases are also searched for in the scripts. On a scenario build it skips the time count.
- **Ride repeats the arrival time near the end.** With the scenario, `/ride/522/` prints 5:59 three times ("Next stop is yours Palo Alto 5:59 PM", "Arrive Palo Alto 5:59 PM", the stop list). Outside this package's Ride ownership (layout at 960px only); left for the owner.
- **Left column at 1440×900 on Now is shorter** than the right now that Also leaving and the tip are gone; nothing reserved, per the brief.
- **The full logo in Now's footer** sits on a white (light) or midnight (dark) ground on `canvas`. A ground-less variant would be a change to `packages/ui/scripts/build-logo.mjs` and an owner call; not made.

## Noticed outside scope
- **On `main` the site header, tab bar and footer are hidden on every page in production**, not just the map: `map/MapPage.astro`'s `<style is:global>` was bundled into `_astro/MapPage.*.css`, which every page loads (checked on caltrip.pages.dev on 2026-11-17). Fixed here (milestone 2) and guarded by `once.mjs`.
- Scripts didn't shrink: every page grew 0.1–0.4 KB gzip (the tip component, the positions helper); table in the PR.
