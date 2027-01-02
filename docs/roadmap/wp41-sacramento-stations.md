# WP41 Sacramento's stations: every station by line, with scheduled departures

Labels: `screen`, `a11y`, `data`. Branch: `thread/sacramento-stations` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02). Issue: #307.

You are one thread making the Stations screen take a region, so that `/sac/stations/` lists SacRT's 55 stations by line and a station's pane shows its scheduled departures by direction. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › Stations in a region, Sacramento's data and Live data, and [`docs/screens/stations.md`](../screens/stations.md).

**Depends on:** WP40 merged (the region object, the prefix, the header). WP42 (station pages) and WP44 (place search) start after you.

**Know before you start:**

- `pages/stations/index.astro` builds its list with `stationsList(pageNetwork(), STATIONS…)` (`lib/stationsList.ts`). The builder already works from a network and with no Caltrain stations.
- The pane (`stations/StationPane.tsx`) branches on `file.empty`, which only Caltrain has. A station of another system gets "Lines here" and "Caltrip has no departure times for … yet" (`PaneLines.tsx`). `PaneDepartures.tsx` is Caltrain's and stays Caltrain's.
- Caltrain's departures come from one file per station (`pages/schedule/[station].json.ts`, `lib/trips.ts`), cut at build time.
- `stations/model.ts › NOUN` and the chips are keyed by system; the page spells counts as words only up to six.
- The feed is valid from 2027-01-03 to 2027-04-03 and has a holiday swap on 2027-01-18.

## What to build

1. **The list by region:** the page and `stationsList` take the region; Sacramento's shows SacRT's two lines with their stations in order, each with the system's mark. System chips show only from two systems up. Counts as words go as far as the data needs.
2. **A station's departures file,** cut at build time from the region's trips: each direction's departures for each kind of day, with destinations, under `/sac/schedule/`. At most 15 KB gzip each.
3. **The pane's scheduled departures,** a new part for any system with a timetable: the next few each way, each with its destination and time, under a line that says they are SacRT's published schedule and gives the feed's dates. It picks the day's service from the calendars, holiday swaps included, and says so when today is outside the feed's dates.
4. **What the pane says it doesn't have:** no live times for SacRT yet; no fares, with a link to SacRT's own fare page (check the link resolves).
5. **The sources page** names SacRT's GTFS, its version and dates.
6. **Service worker and `qa:browser`:** Sacramento's Stations and its schedule files are kept offline as the Bay's are; `/sac/stations/` and `/sac/stations/?station=<one>` join the routes.
7. **Docs, pictures, `pnpm verify`.**

## Rules that hold

- One Stations screen. No Sacramento-only list, island or pane; no test of a region's id.
- `/stations/` is unchanged for a Bay rider: its tests pass with their expectations untouched and its pictures match before and after.
- Every time shown is from SacRT's published schedule and says so. No delay, track, fare or live time appears.
- "Caltrip has no live data for SacRT yet" is the wording until WP48; never "No live data right now", which means an outage.
- Place search and "Near me" aren't shown on Sacramento's Stations until WP44.
- Without script every line and station is on the page as links.
- `/sac/stations/` under 45 KB gzip first script; the region's network and timetable files are in no script.
- Times use `--ct-font-mono` with tabular figures and never fade.

## You own

- `apps/web/src/lib/{stationsList,stationPane,trips,sources}.ts` and their tests; `apps/web/src/stations/**`; `islands/StationSearchIsland.tsx`
- `pages/stations/index.astro`, `pages/stations/pane/[system]/[slug].json.ts`, `pages/schedule/[station].json.ts`, and their Sacramento addresses
- `apps/web/e2e/stations-region.spec.ts` (new); the lines of `pages/sw.js.ts` and `scripts/qa-browser.mjs` for these routes
- `docs/screens/stations.md`, `docs/handoff/sacramento-stations.md`, your row in `docs/roadmap.md`

Not yours: `pages/stations/[id].astro` (WP42), `stations/Places.tsx` and `lib/places.ts` (WP44), `apps/web/src/baymap/**`, the kit.

## Done when

- [ ] `pnpm verify` green; `pnpm qa:browser --routes /stations/,/sac/stations/` green at both sizes in both themes.
- [ ] `/sac/stations/` lists 2 lines and 55 stations, counted from the data.
- [ ] Unit tests pin the departures file's builder and the day's service choice: a weekday, a Saturday, a Sunday, 2027-01-18, a day before the feed starts and a day after it ends.
- [ ] `e2e/stations-region.spec.ts` at 1440×900 and 390×844: the list, opening a pane, departures each way with their source line, a one-platform downtown station, reduced motion, without script.
- [ ] Axe clean on `/sac/stations/` with a pane open, both themes.
- [ ] The Bay's `stations-*` specs pass untouched; before-and-after pictures of `/stations/` in the PR.
- [ ] Script size for both routes in the PR.
- [ ] Checked on the PR's Pages preview on a phone.

PR titled "Stations: Sacramento's stations, with scheduled departures".
