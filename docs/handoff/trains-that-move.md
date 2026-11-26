# Handoff — `trains-that-move` thread (WP18, Map M4, #177)

Written in the PR that closes #177. `docs/map.md` › Every system's trains carries the spec; this file is what the next threads need on top of it.

## Shipped

- **Where a train is between reports** (`apps/web/src/baymap/moving.ts`): `alongAt`, `speedAt`, `tailAt`, `haloAt`, `corrected`, `isFresh`. Pure, on the page's clock.
- **Points and stretches along a line** (`baymap/along.ts`): `measure`, `pointAt`, `slice`. `PageLine` gains `lengthM` (`baymap/server.ts`); a test holds every line within 0.5% of the network file's length, so the page and the service agree where "4,000 m along" is.
- **The layers** (`baymap/trainLayers.ts`, lazy, with the controller): `frame` (pure), `features`, `addTrainLayers` (five layers, two sources, a `requestAnimationFrame` loop at 10 frames a second, paused while hidden, a jump on return), `measureLines`. Paint in `baymap/style.ts` › `vehiclePaint`, `MARK`, `VEHICLE_LAYER`, `VEHICLE_SOURCE`. The controller (`baymap/controller.ts`) gains `setVehicles`, `vehiclePositions`, the `clock` and `onPickVehicle` options, and moves Caltrain's chips onto their marks; a tap on a train beats the station under it.
- **Words and picking** (`baymap/words.ts` › `systemNote`, `howKnownNet`, `otherTrainSaid`, `feedOwner`; `baymap/selection.ts` › `Picked` gains `other` and `train.net`, `resolvePick(id, trains, net)`); `baymap/sheets.tsx`: each system's row from the network view, the train key's sources, the picked card for another system's train, "Following" under reduced motion, the Area's live slot.
- **The island** (`apps/web/src/islands/BayMap.tsx`): `network` instead of `vehicles` (which it opens only when the service answers `not-found`), the page clock, Caltrain from the view (`baymap/network.ts` › `caltrainFrom`, `timetableVehicles`), `connections:<station>` while a station with connections is the Area, `window.__caltripTrains()` in e2e builds.
- **Connecting departures** (`baymap/ConnectionsLive.tsx`, styles in `BayMap.module.css` › `.conn*`).
- **`apps/web/src/lib/live.ts`**: `Live.clockOffsetMs`, the service's clock minus the device's from the stream's heartbeat, with 511 too. Three lines outside this package's paths; see Deviations.
- **Tests**: `moving.test.ts`, `along.test.ts`, `trainLayers.test.ts`, `words.test.ts`, `connections-live.test.ts`, additions to `selection`, `sheets`, `network` and `style` tests; `apps/web/e2e/map-trains.spec.ts` (with axe and screenshots at both sizes and themes on `/map/` and `/map/millbrae/`), `e2e/fixtures/{network,connections-millbrae}.json` and `e2e/fixtures/marks.ts` (`withMarks(n)`); `map-chrome.spec.ts` now runs with 200 marks.

## Start constants, final values

| constant | where | value |
| --- | --- | --- |
| `HALO_CAP_S` | `baymap/moving.ts` | 180 s (halo widest at 3 minutes) |
| `TAIL_S` | `baymap/moving.ts` | 30 s |
| `CORRECT_MS` | `baymap/moving.ts` | 600 ms, the kit's `glide` curve |
| `MIN_SPEED` | `baymap/moving.ts` | 0.5 m/s (slower is standing: no tail) |
| `JUMP_M` | `baymap/moving.ts` | a correction over 2,000 m jumps |
| `RING_FRESH_MS` | `baymap/moving.ts` | a report under 20 s old rings |
| `FRAME_MS`, `MAX_FRAME_MS` | `baymap/trainLayers.ts` | 100 ms to 1 s: a frame when the fastest mark has moved 0.5 px on screen, every 100 ms while a ring goes out or a correction glides (`frameInterval`) |
| `RING_MS` | `baymap/trainLayers.ts` | 1.4 s, once, `arrive` curve |
| `GAP_MS` | `baymap/trainLayers.ts` | frames over 5 s apart are a jump |
| `QUIET_MS` | `baymap/trainLayers.ts` | 5 s after the tab comes back, reports (the reconnect's catch-up) ring for nobody and jump |
| `HALO_STEP_S` | `baymap/trainLayers.ts` | 30 s (reduced motion: the halo steps) |
| `HIT_PX` | `baymap/trainLayers.ts` | 22 px each way (a 44 px target) |
| tail pieces | `baymap/trainLayers.ts` | 5, opacity 0.11 to 0.55 |
| `MARK` | `baymap/style.ts` | dot 6 px on a 2.5 px `surface` edge; estimated 4 px, no edge, blur 0.6; timetable hollow, 2 px edge; halo 6 + 12 × age px at 0.2; ring 6→22 px, 0.9→0; tail 10 px, 55%; picked 8 px `ink` ring, 2.5 px |
| picked pulse | `baymap/trainLayers.ts` | Signal: ×2.75, opacity 0.55→0, 1.6 s (`DUR.signal`), `arrive` curve |
| `CONNECTION_ROWS` | `baymap/ConnectionsLive.tsx` | 4 per system |
| gone | `baymap/ConnectionsLive.tsx` | a departure over 60 s past is dropped |

## Stubbed or deferred

- **The side pane's final look**: still the prototype's layout; the Area's live rows fill its slot as it is. #190 (Claude Design hand-off) is the follow-up.
- **The real-service check on the Pages preview** (Task 7 Step 4): in the PR, done or scheduled there.

## Deviations from the spec

- **The page's clock with 511** (plan: "`useNow`, which follows the service's clock"): `useNow` follows the service only for a replay; with 511 it is the device's. The map places marks by `Date.now() + Live.clockOffsetMs` (the heartbeat's offset, added to `lib/live.ts`), so a wrong device clock draws the right picture. Other islands still use the device's clock with 511; the Caltrain timetable estimates on this page now follow the service's.
- **Tails** (plan: a `line-gradient` with `lineMetrics`): MapLibre's `line-gradient` can't vary by feature, so it couldn't take each system's colour. Each tail is five pieces with a data-driven opacity rising toward the mark.
- **Caltrain's marks**: its dot, its state and its pick stay the DOM chip's (as M3 built them); the layers draw its tail and ring only, so no Caltrain dot or halo is drawn twice. Caltrain's ageing halo is therefore still M3's (a still halo after 90 s), not the widening one.
- **Caltrain trains 511 doesn't place** are kept from the timetable, as hollow marks on the network line (`timetableVehicles`), as M3 listed them.
- **Reduced motion**: a mark holds where it was placed when its report came until the next report (it doesn't creep), and the halo steps every 30 s rather than widening.
- **No rings on opening the page** as well as on coming back to it: a page that opened with 50 fresh reports would ring 50 times at once.
- **The picked ring is `ink`**, not the mockup's `signal` red (M3's call: `signal` never means picked).
- **The Area's source line** is the page's own line, not the kit's Provenance, whose live wording is always "Live from 511" (untrue for BART's estimates).
- **`ConnectionsLive` takes `expected`** (the systems the station connects to) for its Skeleton and for "No live times right now" without the service.
- **Sheet tests are `.test.ts`** (the app's Vitest config includes only `*.test.ts`), as M3's.
- **Fixtures** come from the production service (Thanksgiving, Nov 26, 2026, 11:43 AM PT), not `pnpm live:dev`: the replay is late evening and Millbrae's BART had no departures in it. Their `source` is already `511`.
- **Row wording beyond the plan's**: "· not current" after a system whose feed is late but still has trains; "boats" for ferries; "N trains · from the timetable" for a system with no positions but timetable trains; Caltrain's row counts the trains only the timetable places too ("10 trains · positions from 511 · 2 from the timetable"), as the list and the map show them.
- **Another system's picked train says "expected 6:41 PM"** (511's or BART's prediction), or "scheduled" for a train placed from the timetable, where the plan's example said "at 6:41 PM".
- **Ten frames a second only when they show something** (plan: always 100 ms): zoomed out a train moves well under a pixel a second, and Lighthouse on the preview measured 145 s of blocking time on `/map/` with a fixed 100 ms. The timer is a `setTimeout` to the next frame, and `requestAnimationFrame` every frame only while another system's picked train pulses.

## Known bugs and rough edges

- A chip can still cover a station's name in a busy stretch (#187, M3's).
- The page clock is to the second: the heartbeat's clock is (RFC 3339 without fractions), and `network.ts` › `pageOffsetMs` rounds the offset so a heartbeat's latency doesn't nudge every mark. It can be up to a second off the service's: about 30 m for a train at speed.
- Between a new report and the next frame (100 ms) a mark's tail is cut back to the reported place, so tails shorten after each report and grow again over 30 s.
- The network file names some stations as the feed does ("Millbrae BART"); the Area heading strips the system's own name ("BART · Millbrae").

## Noticed outside scope

- `useNow` (`apps/web/src/lib/live.ts`) ignores the heartbeat's offset with 511, so countdowns on other pages follow the device's clock: #196.
