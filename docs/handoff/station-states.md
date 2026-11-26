# Handoff — `station-states` thread (WP19, Map M5, #178)

## Shipped

- **The service:** each station departure carries `arrivesAt` and `leavesAt`, 511's own arrival and departure events for the stop (`services/live/internal/merge/{types.go,merge.go}`; tests `TestDepartureCarries511sArrival`, `TestNoArrivalEventNoArrivesAt`, `TestScheduleOnlyHasNoArrivesAt`, `TestCarriedDelayHasNoArrivesAt`, `TestFirstStopHasNoArrivesAt`). Never from the timetable or a carried delay; no `arrivesAt` at a first stop. `expectedAt` and `delayMinutes` are unchanged. A departure whose reported fix is at the platform (within 300 m, the stop still predicted) now stays `boarding` past its expected time instead of turning `departed` after 2 minutes (`TestHeldAtPlatformStaysBoarding`): that is how "511's position says it is stopped here" reaches the Station view, since a reported Caltrain fix is always placed between two stops and never sets the network view's `standing`. The client type is `LiveDeparture` in `packages/data/src/live/views.ts`; `services/live/README.md` documents both.
- **The states:** `apps/web/src/baymap/platform.ts`: `platformTrains` (arriving from `ARRIVING_S` = 60 s before the arrival, at the platform until the departure, departing for `DEPARTING_S` = 30 s; 511's position wins; one per direction; none from the timetable, a cancelled train or a stale view), `nextTrains` (within `NEXT_WITHIN_MIN`), `bannerText`, `rowStatus`, `STATE_WORDS`. Tests `platform.test.ts`.
- **The kit:** `packages/ui/src/components/PlatformPlan/` redrawn in pixels (HTML boxes and an SVG rail strip per track; rails and ties on whole pixels; no text under 11px; no raster or pattern images) with `arriving`, `at-platform`, `departing` and `next` trains, `banners` in one polite status region with the Signal dot, and an `ends` prop. `boarding` and `departed` still work. README and preview (a stepper through the states, two directions at once, Diridon) updated; `docs/kit.md` › PlatformPlan. Tests `packages/ui/test/platformplan.test.tsx` and a motion-twin check in `keyframes.test.ts`.
- **The view:** `apps/web/src/baymap/station.tsx` draws from `platformTrains` on a one-second clock, reads `standing` from the `network` view, outlines the next train, and its sheet's first section ("At the platforms") lists the drawn trains with their state in words where the minutes would be. Station rules in `BayMap.module.css` (the plan box scrolls; the state line). Tests `station.test.ts`.
- **Browser:** `apps/web/e2e/map-station.spec.ts`: the train walked through at 0, 25, 75 and 110 s on the page's clock; the words never blink and the dot pulses; reduced motion; no live data; each state at 390×844 and 1440×900 in light and dark with axe (WCAG 2.2 A/AA), Archivo loaded and nothing overlapping. `SHOTS=<dir>` keeps the screenshots: `docs/handoff/station-states/station-<state>-<width>-<theme>.png`.
- **Kit preview shots** at 320, 390 and 720 px, light and dark, each state: `docs/handoff/station-states/platformplan-<width>-<theme>-<state>.png` (axe clean, no overflow, Archivo and Overpass Mono loaded). Mounted from `preview.html` against `pnpm ds:build`'s `tokens.css`, `components/bundle.css` and `components/bundle.js` with React 18.3.1 UMD, in a scratch folder outside the repo.
- Docs: `docs/map.md` › Station (new section) and the sheet's Station line.

## Stubbed or deferred

- **A train ending its run** isn't in a station's departures (the service lists none for a terminus), so it is never drawn arriving at its last stop. Unblocked by the service listing arrivals at a terminus.
- **The production check** of one train walked through on the Pages preview: the preview reads the production service, which sends `arrivesAt`/`leavesAt` only once this merges and deploys. The owner watches one train at a busy station after the deploy.

## Deviations from the spec

- **Two fields, not one.** The plan adds only `arrivesAt` and expects `expectedAt` to be 511's departure. At a stop with no published dwell (every Caltrain stop) `expectedAt` is 511's *arrival* (the delay is measured against it, and Plan, Now and the boards read it), and 511 sends a departure 60 s after the arrival (211 of 223 stop updates in the evening recording). With `arrivesAt` alone "At the platform" would never be true by the times, so the service also carries `leavesAt`, and `expectedAt` keeps its meaning.
- **The departing banner's dot is still and grey**, as in the storyboard; arriving and at the platform pulse.
- **The departing train rests a fifth of the way along**, number in view, rather than leaving the frame: the storyboard shows its number as it pulls out. It is removed after 30 s.
- **The next-train outline** is anchored at its approach end inside the track, not centred, so a long note ("in 12 min, scheduled") is never clipped at 390.
- **The state words in the sheet** sit on a line under the drawn train's row (the minutes withheld), since DepartureRow is another package's; "Boarding now" became "At the platforms".
- Without any live view the sheet says "No live times from 511 right now, so no train is shown at the platforms." rather than "No train at the platforms right now." (which would claim to know).

- **"Stopped here" comes from the station view's `boarding` status**, not only the network view's `standing` as the plan says: for Caltrain, `standing` is set only by an estimated place (at an origin or terminus), which is not a position. The client counts a `boarding` departure and a network vehicle *reported* standing here; an estimated one never holds a train.
- **At a train's first stop it is never "Now arriving"** (the plan's rule for a departure with no arrival would say so for every train leaving San Francisco): it is at the platform by its position, then departing.

## Known bugs and rough edges

- **The plan's outline and the sheet can differ by a delay:** the next-train outline counts down to 511's time; the sheet's "Next departures" are the timetable board's, as before this package. Seen at review; the sheet's live delays are the board's business.
- **A departing train is removed without moving** when its 30 s are up (it rests a fifth of the way along, number in view, then is gone).

- `e2e/live.ts` answers `/sse/<topic>` with one snapshot and ends the response, which a browser treats as a dropped stream, so any view it serves turns stale at once. `map-station.spec.ts` holds the stream open with an in-page EventSource stand-in; `live.ts` itself is unchanged (not this package's file).

## Noticed outside scope

- None filed.
