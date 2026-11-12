# Handoff — `screens-whole` thread (WP1, #67)

Written by the thread in its PR. Delete it at the end of the pass once the specs carry what is still true; `docs/screens.md`, `docs/kit.md`, `docs/data.md` and `docs/adr/0002-island-runtime.md` already do.

## Shipped

- **ADR** `docs/adr/0002-island-runtime.md`: script per page (gzip and brotli, framework against app) on `main` and after WP1, with the options. Stay on React (D2). `apps/web/scripts/script-size.mjs` (`pnpm --filter @caltrip/web size`) measures a build.
- **Kit props** (`packages/ui/src/components`), each with its README and `preview.html`:
  - TabBar: `orientation="responsive"`, Map destination (new `map` icon), `hide`.
  - SavedTrip: `startHref`/`reverseHref`, `reminded`, `eyebrow`, `notice`, and "Leaves in" across midnight and in hours.
  - DepartureRow: `trackSoon`; countdowns in hours.
  - AlertCard: `when`. Search: `action`/`name`. ConnectionCard: `abbr`.
  - Timetable: row `href`, `data-service`, optional `now`.
  - EmptyState: `headingLevel` 1.
- **Stubs gone.** `apps/web/src/stubs` is deleted and every import is from `@caltrip/ui`. `apps/web/astro.config.mjs` marks the kit's component modules free of side effects, so the barrel tree-shakes.
- **Deviations.** #22 Timetable header and station bar (`src/components/StationBar.tsx`, shared with Plan), track pills in the live hour, chip links. #23 the "Also" line (`Connection.minor`) and the station notice under the header. #27 replay is dev-only (`?replay`). #29 safe-area padding, plus the header's stacking context lifted so Plan's bars no longer paint over the TabBar.
- **Late night.** `packages/data/src/gtfs/pair.ts` (`nextTrips`, `lastDeparture`, `firstDeparture`, `tripsOn`) and `apps/web/src/lib/hero.ts` (`heroAt`). `?at=<ISO>` sets the moment on Now and Plan. Tests: `packages/data/test/pair.test.ts` and `apps/web/test/late-night.test.ts`.
- **Every pair and the weekend (D3, #62).** `packages/data/src/gtfs/origin.ts` and `apps/web/src/pages/schedule/[station].json.ts` write 31 files. `apps/web/src/lib/trips.ts` is lazy-loaded by Plan and Timetable. The default pair's weekend timetable renders at build time. `/ride/N` exists for every train on the service day (112 pages, northbound fixed).

## Script per page (KB gzip)

| page | `main` | WP1 | change |
| --- | --- | --- | --- |
| `/` | 78.2 | 79.7 | +1.49 |
| `/plan` | 76.6 | 77.7 | +1.18 |
| `/timetable` | 76.5 | 78.3 | +1.82 |
| `/stations/san-jose-diridon` | 77.1 | 76.3 | −0.81 |
| `/stations/22nd-street` | 76.0 | 75.2 | −0.75 |
| `/stations` | 71.5 | 72.1 | +0.55 |
| `/ride/526` | 75.5 | 75.0 | −0.50 |
| `/alerts` | 0 | 0 | 0 |
| `/map` | 98.0 | 96.7 | −1.31 |

Every island page is still 5–10 KB over the 70 KB budget, because React alone is 67.1 KB (D2 accepted this; WP5 revisits). Framework, app and brotli splits are in the ADR.

## Per-origin schedule files (KiB, feed 20260922)

| station | raw | gzip |
| --- | --- | --- |
| san-francisco | 128.6 | 9.9 |
| 22nd-street | 142.2 | 10.7 |
| bayshore | 130.8 | 9.7 |
| south-san-francisco | 143.3 | 10.7 |
| san-bruno | 131.0 | 9.8 |
| millbrae | 142.1 | 10.8 |
| broadway | 40.9 | 3.4 |
| burlingame | 131.2 | 9.8 |
| san-mateo | 142.3 | 10.9 |
| hayward-park | 131.5 | 9.8 |
| hillsdale | 142.5 | 10.8 |
| belmont | 131.1 | 9.7 |
| san-carlos | 131.4 | 9.7 |
| redwood-city | 143.0 | 10.8 |
| menlo-park | 138.2 | 10.5 |
| palo-alto | 142.8 | 10.9 |
| stanford | 0.7 | 0.4 |
| california-avenue | 139.2 | 10.5 |
| san-antonio | 138.6 | 10.5 |
| mountain-view | 143.6 | 10.9 |
| sunnyvale | 140.0 | 10.7 |
| lawrence | 135.2 | 10.2 |
| santa-clara | 135.5 | 10.2 |
| college-park | 6.1 | 0.9 |
| san-jose-diridon | 135.6 | 10.5 |
| tamien | 64.8 | 3.9 |
| capitol | 4.0 | 0.8 |
| blossom-hill | 4.0 | 0.8 |
| morgan-hill | 4.0 | 0.8 |
| san-martin | 4.0 | 0.8 |
| gilroy | 3.3 | 0.8 |

None is near 30 KiB gzip, so no split is needed. If one grows past that, split it by service day: weekday and weekend files.

## Screenshots

In `docs/handoff/screens-whole/` (390×844 unless named desktop):

- Before and after for each deviation: `22-timetable-*`, `23-station-*`, `27-ride-*`, `29-footer-*` (with a 34px bottom safe-area inset emulated), and `29-tabbar-plan-*`.
- Late night, in dark: `late-2330`, `late-0045`, `late-0430`.
- Other pairs: `pair-now-hillsdale-diridon`, `pair-plan-mountainview-sf`, `pair-timetable-mountainview-sf`.
- Weekend: `weekend-timetable-sf-paloalto`, `weekend-timetable-mountainview-sf`.
- Desktop: `desktop-*`.

## Stubbed or deferred

- **Canvas comparison not done.** The canvas artifact sits behind a Cloudflare bot check from this devbox's data-centre IP, so #22 and #23 follow the issue text and the board names in it. Whoever can open the canvas should compare `22-*` and `23-*` with their boards. The kit SavedTrip stacks the two hero times vertically, where the old stub put them side by side; which one the canvas shows is worth checking in WP6.
- **StatusStrip is static HTML on Now** to stay within +2 KB. It shows only with the page's own trip, because its "Your route" line is about San Francisco → Palo Alto. WP4 re-islands it when alerts come from the live service.
- **Plan and Now are schedule-only for other pairs.** The fixture's live layer covers only the default pair. WP4 brings live data to every pair.

## Deviations from the spec

- **TabBar has six destinations.** The kit README said "do not add a sixth tab", but the issue asks for Map. The README now caps it at six.
- **Timetable empty panels are a plain line, not EmptyState.** This keeps `/timetable` inside +2 KB; it is noted in `docs/screens.md`.
- **Station board rows show the destination, not the arrival**, as the kit's DepartureRow does: "to San Francisco". The old stub printed "San Francisco 6:59 PM".

## Known bugs and rough edges

- Native selects truncate long names in the one-row station bar at 390 ("San Franci…"). They are still readable when open and announce in full.
- `?at=` on Timetable isn't supported (Weekday stays anchored at the scenario's moment); Now and Plan honour it.

## Noticed outside scope

- `packages/ui/package.json` could declare `"sideEffects": ["**/*.css"]` instead of the Vite plugin in `astro.config.mjs`. The package file isn't in WP1's paths: #80.
