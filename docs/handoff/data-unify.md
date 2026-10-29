# Handoff — `data-unify` thread (task 2.1, #35)

Written by the thread in its final PR. Delete at the end of the pass once the specs carry what is still true.

## Shipped

- `apps/web/src/data/` is deleted. `apps/web/src/lib/schedule.ts` is the screens' only way into the data. It runs in Astro frontmatter only: stations, zones, fares, departures and stops come from `@caltrip/data/caltrain` (GTFS feed 20260922). Tracks, delays, boarding, alerts, connections, facilities and the live age come from `@caltrip/data/fixtures`, at the fixture's `NOW`.
- The scenario window is the trains that left in the last 40 min through the next 3 h, which is the same 12 SF → Palo Alto trains as before. Station boards keep their −10 / +90 min window.
- Every station page now has a GTFS board in both directions. `/ride/N` exists for every train a page links to: the 12 saved-pair trains plus 148, 420, 820 and 822 from other stations' southbound boards. Each ride page shows the train's full published stops.
- `apps/web/src/lib/clock.ts`: `clockHHMM` / `clockMinutes(now, timeZone)`. Every stub and island that takes `now` now takes `timeZone` too, and the pages pass `America/Los_Angeles`: SavedTrip, DayPart, Cadence, Timetable, Plan and the Timetable island.
- `apps/web/test/zones.test.ts` (#33) renders each station page with the Astro container API and checks "Zone N" against `generated/caltrain.json`, read raw, for all 31 stations. It fails if any zone drifts. `vitest.config.ts` now uses `getViteConfig` so tests can render `.astro` files.
- `packages/data`: `Connection.abbr?` added. The fixture now carries the copy the screens render: alert titles, bodies and impacts, and nine Diridon connections with `abbr`. It also gains `connections`, `facilities` (Diridon, illustrative), `LIVE_AGE_SECONDS` and a 155 entry in the real-time layer (trip present, no platform yet, which the boards show as "track soon").
- Specs: `docs/data.md` (abbr, Diridon board, "How the web app reads it") and `docs/screens.md` (station boards).

## Stubbed or deferred

- Plan, Now and Timetable still precompute only SF → Palo Alto on weekday evenings. Other pairs and the Weekend tab show empty states, even though the GTFS has them: #62.
- `apps/web/src/map/data` is still the map's own stand-in. That's lane B, #39.

## Deviations from the spec

- **"Built HTML matches main's except for the corrected zones."** It doesn't, and it can't without copying wrong data. Main's boards came from a fixture that knew only the SF → Palo Alto trains and the 526's stops. So Palo Alto's southbound board listed trains that end at Palo Alto, Millbrae showed only the 526, SF boards gave every destination as "Palo Alto", Diridon northbound left out 429 and 157, and ride pages for 11 trains had no intermediate stops. Every difference is listed in the PR. The rule I followed: keep each screen's scope (which boards, which window), and fill gaps the stand-in left with the published schedule. Copy that described the stand-in ("once generated", "the fixture carries…") was reworded.
- **"Per-page script stays at or below main's."** Pages without a `now` component are equal or smaller (ride −157 B gzip). `/`, `/plan` and `/timetable` grow by about 0.2 KB gzip. That is the `clock` chunk (`toLocaleTimeString` with `timeZone`), which the `timeZone` criterion requires. No island bundles the schedule JSON.

## Known bugs and rough edges

- None new. The fixed TabBar covers content in full-page screenshots, as on main (#29, in 2.3).

## Noticed outside scope

- Station names: the GTFS `short` names differ from the old stand-in ("S. SF", "Mtn View"). No screen in lane A prints `short`, so nothing changed here.
- Stanford is a GTFS station with no weekday trains; its page says so.
