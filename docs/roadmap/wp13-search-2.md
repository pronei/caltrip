# WP13 Place search, second pass: the review's fixes, offline, and BART and VTA stations

Labels: `screen`, `data`, `a11y`, `enhancement`. Branch: `thread/place-search-2` from `main`. Agent: any.

Place search shipped in #102 (WP8) with its review findings open: the three review comments on that PR were posted after its last commit and none was addressed before the merge. Two follow-up issues came out of it (#100, #101), and the owner's next step for search was always other agencies' stops. This package does all of it: fix what shipped, make it work offline, then answer "nearest station" with BART and VTA light rail as well as Caltrain. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/handoff/place-search.md` (› "BART and VTA stops would need"), `docs/handoff/hydration-cls.md`, the review comments on PR #102, and issues #100 and #101.

**Depends on:** nothing; start now. Rebase on `main` before the PR.

## Where `main` is (2026-11-17)

- Islands run on Preact compat (#97); check behaviour in the built app.
- `pnpm check` fails any page over 70 KB gzip; `/stations/` is 16.2 KB. Keep it within 3 KB and put the table in the PR. Lighthouse CI fails a preview on CLS over 0.05 or LCP over 2 s; `/stations/` is at 0 and must stay there.
- No agency logo or wordmark, ever: other agencies are named in words, with a dashed `LogoWell` if a mark is wanted.

## Decisions already made (owner defaults; change them in a comment before you start)

- **Other agencies' stops are BART stations and VTA light-rail stations**, not buses. Muni Metro is out of scope; say what it would take in the handoff.
- **Caltrain stays first.** A place lists its nearest Caltrain stations as now. When a BART or VTA station is closer than the nearest Caltrain station, or the nearest Caltrain station is more than 5 miles away, the card also lists the nearest one or two of each, labelled by agency in words. Only Caltrain stations link to station pages and Plan; the others are plain text with the distance (Caltrip has no pages for them).
- **Stops come from each agency's published GTFS through 511** (operators `BA` and `SC`), like the corridor and connections tools. The key lives in Actions, not on the box: the builder takes `--gtfs-ba=<zip>` and `--gtfs-sc=<zip>` like its siblings, and the committed output is refreshed by a workflow run. If you can't get the feeds onto the box, build and test against small fixture zips, ship the builder and the workflow, and say in the PR that the owner must run it once; don't commit hand-typed stops.

## You own

- `tools/map/build-places.mjs`, `tools/map/build-stops.mjs` (new), `tools/map/check-assets.mjs`, `tools/map/README.md`, `tools/map/package.json`
- `apps/web/public/places/**` (the gazetteer and the new stops file)
- `.github/workflows/` only for a workflow that rebuilds the stops file (use `TRANSIT_511_API_KEY`; invent no secret names; never print a value)
- `packages/data/src/places/**`, `packages/data/test/places.test.ts`, `packages/data/README.md`
- `apps/web/src/islands/StationSearchIsland.tsx` and its CSS, `apps/web/src/lib/places.ts`, `apps/web/src/pages/stations/index.astro`
- `apps/web/src/islands/PlanIsland.tsx`: the effect that reads `?from=` and `?to=` only (#100); WP10 owns the rest
- `apps/web/src/pages/sw.js.ts` (#101)
- `docs/screens.md` › Stations and Plan's query line, `docs/data.md` › Places, `docs/handoff/place-search-2.md`

## Milestones (one commit each, one PR at the end)

1. **What shipped broken (PR #102's review, C1 and M3–M5).**
   - **#100:** Plan honours a lone `?from=` or `?to=`: set that end, keep the other from the saved pair (or the default), and swap if they would be equal. Then "Plan from here" and "Plan to here" on Stations do what they say. Test in `apps/web/test/`.
   - `loadQuery` in `lib/places.ts` forgets a failed import, as `loadPlaces` already does, so search recovers when the connection returns.
   - "Use my location": `aria-disabled` and ignored clicks while asking (not `disabled`, which drops focus to `<body>`); one `role="status"` element that is always mounted and receives the nearest station or the error copy; a failed chunk load says places need a connection, not that the device couldn't find the rider.
2. **Gazetteer quality (M1, M2, m4, and the stations finding).**
   - No freight yards or depots as "Station": drop Protomaps' `railway` landuse, or allow only names that are passenger stations; *Milpitas Automotive Facility*, *Oakland International Gateway*, *Muni Metro East* and the like go.
   - Caltrain's own stations leave the place list (*Lawrence Caltrain Station*, *San Jose Diridon*, *San Jose Diridon Transit Center*, *Millbrae*, *San Francisco 4th & King Street*): match on name or on distance to a station in `@caltrip/data`. They are already the station results.
   - Arenas at `min_zoom` 15 come in (Chase Center, SAP Center, Oakland Arena); school tracks and numbered diamonds go.
   - Dedupe by code-unit order, not `localeCompare`. `check-assets.mjs` gains checks for these: the named arenas present, no Caltrain station among places, no `station` kind whose name matches the depot words.
3. **Ranking and far places (m2, m3).** Place cards reuse the "long way from the Caltrain line" note past `FAR_METRES`; among equal matches a place within reach ranks above one that is far. Matching and nearest-stop work is memoised on the query and the loaded data.
   - Cards that would list the same nearest stations ("stanford" returns five cards, each with Palo Alto, California Avenue and Menlo Park, the same label and the same Plan links) are grouped: the stations once, the places that share them named above. The "Nearest stations, straight-line" label appears once per result list, not per card.
4. **Offline (#101).** `sw.js.ts` treats `/places/places.json` and the stops file like `/schedule/*`: network first, keep the last copy. Offline after one search, place search works; the "Places need a connection the first time" line is then true as written. Check with `astro preview` and `context.setOffline`.
5. **BART and VTA stops.**
   - `tools/map/build-stops.mjs` writes `apps/web/public/places/stops.json`: station-level stops (GTFS `location_type` 1, or parent stations of rail routes) for BART and VTA light rail inside the corridor box, each `id`, `name`, `agency`, `lat`, `lon`, sorted and rounded so rebuilds are stable. Budget 15 KB gzip, checked without network.
   - `@caltrip/data` places: an `Agency` type with labels ("BART", "VTA light rail"); `nearestStops` already takes any stops. Tests: Fremont → a BART station nearer than any Caltrain station; North San José → VTA light rail; Palo Alto → Caltrain only.
   - The island loads `stops.json` with the gazetteer (same lazy path, same failure handling) and renders the extra lines under the rule in "Decisions". "Use my location" follows the same rule. Each agency line says the agency in words and "straight-line"; no times, no fares, no links to pages that don't exist.
   - Millbrae and San Jose Diridon are both Caltrain stations and BART or VTA stations: don't list the same place twice; say "also BART" or "also VTA light rail" on the Caltrain line instead.
   - The small print names the sources: "Stations from BART's and VTA's published schedules via 511."
6. **Specs and handoff.**

## Done when

- [ ] On the preview: "stanford" → "Plan from here" opens Plan from Palo Alto; "chase center" and "sap center" return results; "diridon" shows the station and no duplicate place card; "fremont" and "oakland" show BART stations with the far-from-Caltrain note; "north san jose" shows VTA light rail.
- [ ] Keyboard only: "Use my location" keeps focus on the button while asking and a screen reader hears the result (the status element's text changes; assert it in Playwright).
- [ ] First keystroke offline, then online: the next keystroke loads places without a reload.
- [ ] `/stations/` and `/plan/` first script within 3 KB of `main`; CLS 0 on both; `stops.json` and `places.json` in no bundle. Table in the PR.
- [ ] No invented stops: every stop in `stops.json` comes from a feed, with the feed version in the file's `about`. No agency logo.
- [ ] `pnpm build && pnpm check` green, including the new asset checks and tests; `actionlint` clean if a workflow was added.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of `/stations/` with a Caltrain-only place, a place with BART and VTA lines, a far place, and location found, at 390×844 and 1440×900, light and dark, Archivo loaded.
- [ ] `docs/handoff/place-search-2.md` from the template, listing each of PR #102's findings as fixed or left, with why.

PR titled "search: review fixes, offline places, BART and VTA stations", closing this issue and #100 #101.
