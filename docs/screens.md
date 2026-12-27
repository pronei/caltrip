# Screens

Phone frame 390×844; desktop from 960px, 1440 fluid. Astro pages, HTML first; islands written against React's API and rendered with Preact ([ADR 0002](adr/0002-island-runtime.md)); no client router. Every component comes from `@caltrip/ui`. This file holds what every screen shares. Load the screen you are changing:

| route | screen | spec |
| --- | --- | --- |
| `/` | Now | [`screens/now.md`](screens/now.md) |
| `/plan` | Plan | [`screens/plan.md`](screens/plan.md) |
| `/stations`, `/stations/[id]` | Station index with place search; a station | [`screens/stations.md`](screens/stations.md) |
| `/ride/[train]`, `/timetable` | On board; Timetable | [`screens/ride-and-timetable.md`](screens/ride-and-timetable.md) |
| `/alerts` | Alerts, and alerts on every other screen | [`screens/alerts.md`](screens/alerts.md) |
| `/map…` | Live map | [`map.md`](map.md) |
| `/schedule/[station].json` | not a screen: one file per origin | [`data.md`](data.md) |

Example values below are the fixture scenario's (`PUBLIC_SCENARIO=1`, [`data/scenario.md`](data/scenario.md)).

## One fact once

A fact appears once per screen, where a rider looks for it. A second appearance must add something (a destination, a comparison, a countdown). A block that says "no data yet" is not shown. A link that is the same on every page lives in one place. Nothing is added to fill a column.

`apps/web/scripts/once.mjs`, in `pnpm check`, holds the built HTML to it: no time printed more than twice in `<main>`, the heritage sentence on `/` only, "not affiliated" once per page. It can't see what islands render.

## Shell

- **Header:** the Caltrip mark (the kit's generated icon at 40px, `alt=""` beside the word) and a search link to `/stations#station-search`. Nothing in `apps/web` draws the mark. No language control until there is a second language.
- **TabBar:** Now, Plan, Timetable, Stations, Map, Alerts; a fixed bottom bar on phones, the top nav from 960px. The body is padded, and the root scroll-padded, so the footer and focused controls clear the bar (WCAG 2.4.11).
- **Footer:** the full one on Now only; elsewhere one line, the disclaimer and the caltrain.com link; none on map pages.
- **Icons and sharing:** `pnpm --filter @caltrip/web icons` writes them from the kit's logo files; `pnpm check` fails when a source changed or an output was edited by hand.
- **No-script classes:** `.ct-nojs-show`, `.ct-js-only`, `.ct-nojs-open`, `.ct-nojs-heading`, `.ct-nojs-only` (`styles/app.css`).

## Hydration moves nothing

Every page renders from the build with no moment in it. Without script a page shows what is true all day (`DayTimes.astro`). Islands read the clock after hydration (`lib/live.ts` › `useNow`) and work out the next trains from the origin's schedule file.

- What a page shows before that holds the space of what replaces it (cards, rows, placeholders). CLS ≤ 0.05 on every page at any hour. Where script runs `main` is at least a screen tall, so the footer starts below it.
- `client:load` for what a phone shows first (Now's hero, Ride's card, a station's board, Alerts); `client:visible` or `client:media` for the rest.
- LCP fails over 2.5 s and warns over 2 s (Lighthouse CI, median of 3, phone on slow 4G); on `/map/` it only warns ([`map.md`](map.md) › Performance budget).
- **First script, gzip: ≤ 90 KB on map pages, ≤ 45 KB on every other**, counted on a build with the live URL (`pnpm build:e2e`, then `pnpm check`), and never MapLibre or the schedule JSON (`scripts/script-size.mjs --check`). Measure with `pnpm --filter @caltrip/web size`. What is needed later (open rows, picker lists, other pairs, the map's code) is a lazy chunk.

## The clock and live values

- **"Now"** is the service's clock in America/Los_Angeles: the device's, corrected by the live service's heartbeat, so a wrong phone clock still counts down right. The service day comes from the GTFS calendars. `?at=<ISO>` sets the moment on Now and Plan for screenshots; away from now, Plan is schedule only.
- Now, Plan, Station, Ride, Map and Alerts subscribe after hydration through `lib/live.ts`: one stream per topic per page. 511's values are laid over a run by train and scheduled instant.
- **Every live value says where it came from.** LiveDot gives the age ("Live · 40 s ago", "Stale · 3 min") from the service's own flag; Provenance says "Live from 511, updated 40 s ago" or "From the published timetable".
- Say "511 has none right now" only once the stream has answered with a current view (`heardFrom`). While connecting, stale or without a service, say that instead.
- A position placed from 511's stop times (`estimated: "stop-times"`) is never counted as 511's own.
- A built site shows only `source: "511"`. `scripts/honest.mjs` fails a production build that holds a fixture alert, track, delay, connection time or moment.

## Any pair of stations

Pages render San Francisco → Palo Alto. For another pair an island fetches `/schedule/<origin>.json` and filters by destination ([`data.md`](data.md) › Pair queries).

**An empty list says why**, from the calendars, in the same words on Plan, Timetable and Now (`lib/no-direct.ts`):

- **No train today, but on another day:** "No trains from Gilroy to San Jose Diridon today", "No trains on weekends. Next: Monday 5:52 AM." ("on weekdays" for Broadway, "today" on a holiday). After the last: "No more trains … today".
- **No direct train on any day:** "No direct train from Gilroy to Palo Alto", "Change at San Jose Diridon.", with the days of a leg that has no train left today and a link per leg: its plan while both still run today, else its timetable. No two-leg planner.
- The change is never named when San Jose Diridon is an end of the trip, nor for Broadway and South County, whose trains never run on the same day.
- A station no train calls at (Stanford) says that.

## Offline

`/sw.js` is built per deploy (`src/pages/sw.js.ts`). It keeps `/timetable/`, Now, Plan, Alerts and ride pages as visited, the last-visited station page, the four most recent schedule files, `/places/*` and the hashed build output, following Vite's dependency lists so a first visit works offline however soon the rider leaves. A page it lacks falls back to `/timetable/`. Map pages aren't kept.

Across deploys: a new worker keeps the previous deploy's `/_astro/*`, so an open tab can still load its chunks, and carries the places files over; everything else older goes. Pages and data are read only from the current deploy's cache. A tab whose chunk is gone anyway reloads once, if the site's HTML shows a new deploy (Base's `vite:preloadError` listener).

Islands keep their last live copy on the device for up to 6 hours and show it when the service can't be reached: always stale, with its age, labelled as this device's copy. OfflineBanner sits under the header on every page: "Offline · timetable saved Fri 13, live times as of 12:56 PM", or "Offline · showing what's saved on this device".

## Motion on screens

The grammar is in [`kit.md`](kit.md) › Motion.

- **Nearing departure:** a board row's minutes roll in the last ten minutes; its chip gets the Signal ring in the last two and while boarding; a departed row dims and "Departed" Arrives. Rows that move carry to their place (`islands/Row.tsx`).
- **Delays** roll 8px. On Ride a delay change gives a haptic tick, after a touch.
- **Between pages:** cross-document View Transitions. The train chip and the station name glide across; **a time is never carried**, because the two pages show different times. Names are set at click time by a script in `Base.astro`.
- Board countdowns round to the nearest minute; the hero counts on the minute. They can differ by one for half of each minute (the owner's open question).
