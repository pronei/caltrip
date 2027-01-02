# WP42 A page for each Sacramento station

Labels: `screen`, `a11y`. Branch: `thread/sacramento-station-pages` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02); Caltrain's pages must come out looking the same. Issue: #308.

You are one thread making the station page a shared page, so each of Sacramento's 55 stations has one at `/sac/stations/<id>/`. Any station with a timetable gets the generic parts; Caltrain's stations keep theirs. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › A station's page, and [`docs/screens/stations.md`](../screens/stations.md) › A station.

**Depends on:** WP41 merged (the region's departures files and the pane's scheduled departures). WP43 (photos) starts after you. WP44 runs beside you and doesn't touch your files.

**Know before you start:**

- `pages/stations/[id].astro` is Caltrain-only: it reads `lib/schedule`, shows the fare zone, a live board (`islands/StationBoardIsland.tsx`) with tracks, notices, facilities, connections and a link to the platforms view, and gives readers without script the whole day through `components/DayTimes.astro`.
- Its `<style>` block must stay under Astro's 4 KB inline limit, or taps into a station page lose their page transition under the service worker; `scripts/motion-css.mjs` fails the check if it doesn't.
- The roadmap's ruling that other systems' stations have no page stands for BART, Muni and VTA. Sacramento's get pages because SacRT's stop times are in the repo.
- `lib/stationsList.ts › stationHref` sends a station that isn't Caltrain's to the Lines view.

## What to build

1. **The shared page:** one page file for `/stations/<id>/` and `/sac/stations/<id>/`.
2. **The generic parts,** for any station with a timetable: name and lines (name and colour each); the place for a photo; scheduled departures by direction, the next few each way; the whole day's times by direction for weekdays, Saturdays and Sundays, which is also what a reader without script gets; its platforms with the feed's names and a link to find each; a link to the station on the region's map once the map exists; the source line with the feed's dates; the no-fares sentence with SacRT's fare link.
3. **Caltrain's parts,** unchanged, for the main railway's stations.
4. **Links:** Sacramento's list rows link to these pages and open the pane on a plain click, as Caltrain's do; the pane links to the page.
5. **Service worker, `qa:browser`, docs, `pnpm verify`.**

## Rules that hold

- One station page. No test of a region's id; a part shows because the station has the data for it.
- No section without data: no facilities or connections on Sacramento's pages.
- A Caltrain station's page is the same to the eye before and after, and its tests pass with their expectations untouched.
- Every time is SacRT's published schedule and says so; nothing illustrative appears on a Sacramento page.
- The inline CSS limit holds for both kinds of page.
- Under 45 KB gzip first script on every station page.
- A direction is named "to <station>"; colour never names a line alone.

## You own

- `pages/stations/[id].astro` and its Sacramento address; `islands/StationBoardIsland.tsx`; `components/DayTimes.astro`
- The link lines in `lib/stationsList.ts` and the pane
- `apps/web/e2e/station-page-region.spec.ts` (new); the lines of `pages/sw.js.ts` and `scripts/qa-browser.mjs` for these routes
- `docs/screens/stations.md` › A station, `docs/handoff/sacramento-station-pages.md`, your row in `docs/roadmap.md`

Not yours: `stations/Places.tsx`, `lib/places.ts`, `tools/**` (WP44); `tools/photos/**` (WP43); `apps/web/src/baymap/**`.

## Done when

- [ ] `pnpm verify` green; `pnpm qa:browser --routes /stations/millbrae/,/sac/stations/<a two-platform station>/,/sac/stations/<a one-platform downtown station>/` green at both sizes in both themes.
- [ ] The build makes 55 Sacramento station pages, each with departures both ways or, at a line's end or a one-way station, the one way it has and words for the other.
- [ ] Without script a Sacramento station page shows the whole day for each kind of day.
- [ ] Before-and-after pictures of two Caltrain station pages in the PR; they match.
- [ ] Axe clean on a Sacramento station page, both themes; `scripts/motion-css.mjs` passes.
- [ ] Script size for a Caltrain and a Sacramento station page in the PR.
- [ ] Checked on the PR's Pages preview: the transition from the list into a page and back.

PR titled "Stations: a page for each Sacramento station".
