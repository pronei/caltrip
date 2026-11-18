# WP14 One fact once, and the brand in the app

Labels: `screen`, `kit`, `enhancement`. Branch: `thread/once-and-brand` from `main`. Agent: Claude (canvas).

Two things an audit of production found on 2026-11-17 (ten routes, 390×844 and 1440×900, clock fixed at 5:57 PM):

1. **The app repeats itself to fill space.** On desktop Now the same three departures (526 at 6:20, 154 at 6:25, 428 at 6:48) appear four times: the hero with "Also leaving", "Next trains · San Francisco southbound", the glance's "next 6:20, 6:25, 6:48", and the tip. A "From Caltrain" row of three cards (News, Board meetings, Jobs; one sentence each, all linking to caltrain.com's home page) sits directly above a footer link that says the same. Station pages show four "At the station" cards of which two say only that there is no data, and two are the same generic link on all 31 stations. Every page ends with the heritage sentence, its ruler, the caltrain.com link and the disclaimer; map pages state the disclaimer two or three times.
2. **The brand never reached the app.** #93 generated the Caltrip logo into `packages/ui/src/brand/` and the Design System. The site still draws the old red square with two bars in CSS (`.brand-mark` in `apps/web/src/styles/app.css`), `apps/web/public/favicon.svg` is that old mark, and there is no touch icon, web manifest or social image. (Motion is different: WP7, #92, applied the grammar in the app. Nothing to do there.)

Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `packages/ui/BRAND.md`, `packages/ui/src/brand/README.md`, `docs/screens.md`, `docs/facts.md`, `docs/handoff/hydration-cls.md`.

**Depends on:** WP9 (#89) merged: it rebuilds the glance, owns the Now desk island and takes the page shell off the map. Rebase on `main` before the PR.

## Where `main` is (2026-11-17)

- Islands run on Preact compat (#97); check behaviour in the built app.
- `pnpm check` fails any page over 70 KB gzip. Lighthouse CI fails a preview on CLS over 0.05 or LCP over 2 s. Removing blocks changes page height: follow the sized-placeholder pattern in `docs/handoff/hydration-cls.md` and keep every page's CLS where it is.
- No agency logo or wordmark. The Caltrip mark is original; its colours are its own and are not tokens.

## The rule

A fact appears once per screen, in the place a rider looks for it. A second appearance must add something the first doesn't (a destination, a comparison, a countdown). A block that says "no data yet" is not shown. A link that is the same on every page lives in one place. Nothing is added to fill a column.

## Decisions already made (owner defaults; change them in a comment before you start)

- **Desktop Now:** from 960px the hero drops "Also leaving": the board beside it lists those trains with their destinations. On phones, where there is no board, it stays.
- **The tip** shows only when it tells the rider something the list doesn't: a later train that arrives first, or the hero train late or cancelled. Otherwise it is absent, with no placeholder.
- **"From Caltrain"** goes. The footer's caltrain.com link is the one place for it.
- **Footer:** the full footer (heritage line, ruler, link, disclaimer) on Now only. Every other page gets one line: the disclaimer and the caltrain.com link.
- **Station facts:** a card renders only when there is data for that station. Today `facilities` is empty for all 31, so Elevators and Bikes go. "Pay with ParkMobile" is shown on every station including ones with no car park, and `docs/facts.md` has no source for it: remove it, or source it per station in `docs/facts.md` and show it only where true. Clipper is not a station fact; Plan's fare line (WP10) carries it.
- **The language button** ("EN", opening a panel that says the site is in English) goes until there is a second language.
- **Brand in the header:** the generated CT icon, light or dark by theme, beside "Caltrip" in Archivo as now. The full logo carries its own white or midnight ground, so it is for the social image and the home footer, not the header on `canvas`. If a ground-less variant is wanted, that is a change to `packages/ui/scripts/build-logo.mjs` and an owner call; don't hand-edit an SVG.

## You own

- `apps/web/src/pages/index.astro` except the glance block (WP9); `apps/web/src/islands/SavedTripIsland.tsx`: "Also leaving" and the tip only
- `apps/web/src/components/SiteFooter.astro`, `apps/web/src/components/SiteHeader.astro`: the brand and the language control only (the alerts count is WP11's)
- `apps/web/src/pages/stations/[id].astro`: the "At the station" section only (the notice is WP11's); `apps/web/src/pages/stations/index.astro` for Stanford's label
- `apps/web/src/pages/ride/[train].astro` and `RideIsland.module.css`: layout at 960px and up only
- `apps/web/src/layouts/Base.astro`: the `<head>` icon, manifest and social tags only
- `apps/web/src/styles/app.css`: `.brand-mark`, footer and language rules
- `apps/web/public/` icons, `apps/web/public/site.webmanifest`, `apps/web/scripts/build-icons.mjs` (new), `apps/web/scripts/once.mjs` (new)
- `packages/ui/src/brand/**` and `packages/ui/scripts/build-logo.mjs` only if the owner asks for a new variant (own commit; README and preview updated)
- `docs/screens.md`, `docs/facts.md` (parking), `docs/handoff/once-and-brand.md`

Not yours: `PlanIsland.tsx` (WP10 takes Plan's repeats), `StationSearchIsland.tsx` (WP13 takes the search cards), `NowDeskIsland.tsx` and the map (WP9).

## Milestones (one commit each, one PR at the end)

1. **Now.** "Also leaving" off from 960px; the tip under its new rule; "From Caltrain" removed. The right column keeps Plan a trip, the board and WP9's line strip. Reserve nothing for what was removed, and check the column still balances at 1440×900.
2. **Footer.** Full on Now, one line elsewhere, none on the map (WP9 took the shell off it; the sheet's own line is the map's only disclaimer, so drop the desktop top bar's duplicate if WP9 left it). `main.screen-tall` still keeps the footer below the first screen where #105 relies on it.
3. **Station.** Fact cards only with data; the section and its heading disappear when there are none, and Connections moves up. Parking per the decision above. Stanford, which has no trains in the schedule, says so in the station list ("No regular service") instead of looking like the others.
4. **Header.** The language control goes. The brand is the generated icon as an image (`<picture>` with a dark source, `width`/`height` set, `alt=""` beside the visible word), 44px link target unchanged.
5. **Icons and sharing.** `apps/web/scripts/build-icons.mjs` writes, from the kit's icon and logo SVGs: `favicon.svg` (the CT icon), a 180px touch icon, 192 and 512px PNGs with a `site.webmanifest` (name, short name, colours from the tokens, `display: browser`), and a 1200×630 social image from the full logo on its own ground. Outputs are committed and a check fails when they are older than their sources. `Base.astro` links them and adds `og:title`, `og:description`, `og:image`, `twitter:card` and `theme-color` for both schemes. The social image says "Unofficial" in words.
6. **Ride at desktop.** The summary card stays in view while the stops list scrolls (`position: sticky`), so the left column isn't empty space beside a long list. No motion added.
7. **The check.** `apps/web/scripts/once.mjs`, run by `pnpm check` on `dist/`: on Now, Plan, a station page and Ride, at the default pair, no departure time is printed more than twice in `<main>` outside `<noscript>`; the heritage sentence appears on `/` only; "not affiliated" appears once per page; no text matching "arrives with live data" or "Not in the published schedule". Say in the handoff what it can't see (hydrated content).
8. **Specs and handoff.** `docs/screens.md` gains the rule above, in those words.

## Done when

- [ ] At 1440×900 with the clock fixed, each of Now's next three departures appears once in the board and the hero train once in the hero; screenshots before and after in the PR.
- [ ] A station page with no facilities data has no "At the station" section; nothing on any page says data is missing where a block could simply be absent.
- [ ] The browser tab, a home-screen bookmark and a pasted link all show the new mark; the header shows it in both themes; no file under `apps/web` hand-draws the mark.
- [ ] Every page within 3 KB of its script size on `main` (most should shrink) and CLS not higher; table in the PR.
- [ ] No timetable value invented, no claim without a row in `docs/facts.md`, no agency logo.
- [ ] `pnpm build && pnpm check` green, including `once.mjs` and the icon check (`pnpm ds:build` if the kit changed). Don't republish the Design System.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of Now, a station page, Stations, Ride and Plan at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] `docs/handoff/once-and-brand.md` from the template.

PR titled "screens: one fact once; the Caltrip mark in the header, icons and social image", closing this issue.

---

## Update, 2026-11-17 (after #109, #112, #116, #117 and #118 merged; `main` @ `fc568ca`)

Reviewed against `main`. The brief above stands, with these changes. Where they disagree with the text above, this section wins.

- **WP9 is merged**, so the dependency is met. No other thread is working in `apps/web`: the "not yours" list is lifted for the small fixes below.
- **Production is live on 511** (`PUBLIC_LIVE_URL` is set). Check your work against `pnpm live:dev` as well as the schedule-only build.
- **Now, as it is on `main`:** `index.astro` still has the "From Caltrain" block (around line 146) and the tip slot; the glance is now the kit `LineStrip`. `SiteHeader.astro` also holds the alerts-count `<template>` and inline script from #116: leave them as they are.
- **The map still renders the site header and footer** (`Base.astro` renders both on every page; only `main.screen-tall` is map-aware). Milestone 2's "none on the map" is yours to do properly: don't render them on map pages, and check the map's e2e test (`apps/web/e2e/map-chrome.spec.ts`, `pnpm --filter @caltrip/web e2e`) still passes. The desktop top bar's "Unofficial · not affiliated with Caltrain" and the sheet's foot line say the same thing: keep one.
- **Icons:** `apps/web` has no image library of its own. Use what Astro already installs (`sharp`) from `build-icons.mjs`; add no new dependency without saying why in the PR.

**Small fixes that now belong to this package (one commit each, each closing its issue):**

- **#114** Now desk shifts the page 0.082 at 1440×900 when the hero loads: the tip card changes height and pushes the desk. Your tip rule (absent unless it says something) must not make this worse: reserve nothing when the tip is absent at build time, and don't let it appear later above content that is already placed.
- **#119** An elevator outage is labelled "Minor delay". Fix in the kit or the service as the issue describes; Now's status strip must not count it as a delay.
- **#120** "13 of 13 positions are from 511 … the rest are estimated": one shared helper for the map and the Now strip, three cases, one wording for the interval.
- **#110** Plan's time-axis labels overlap at 390px ("12:301:00"): drop a label that would collide with its neighbour.

PR closes this issue and #110 #114 #119 #120.

**Found while doing it** (the PR and `docs/handoff/once-and-brand.md` have the details): on `main` the site header, with the tab bar, and the footer were hidden on every page, not only the map, because `map/MapPage.astro`'s global `.site-header, .site-footer { display: none }` was bundled into a stylesheet every page loads. Base now renders neither on map pages, and `scripts/once.mjs` fails a stylesheet that hides them.
