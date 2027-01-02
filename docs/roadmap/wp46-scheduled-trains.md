# WP46 Trains from the schedule on a region's map

Labels: `map`, `screen`, `data`, `a11y`. Branch: `thread/scheduled-trains` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02). Issue: #312.

You are one thread putting SacRT's trains on Sacramento's map from its timetable: a region's trips become vehicles for the current minute, and they reach the drawing layers, the picked-train card, the glance and the "trains now" list when no live view has them. Each says it is where the timetable puts it. Read `CLAUDE.md` (Motion, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › The map in a region (Trains from the schedule) and Live data.

**Depends on:** WP45 merged. WP47 and WP48's live half start after you.

**Know before you start:**

- The map has two paths for trains. Caltrain's runs `vehiclesAt` over its timetable every 15 s and is keyed by train number, `nb`/`sb`, service and one corridor; it can't draw another system. Other systems' vehicles come only from the live service's network view and go to `setVehicles`, then `frame()` (`baymap/trainLayers.ts`).
- The layers already accept `source: "timetable"`, and `alongAt` (`moving.ts`) moves a vehicle toward its `next` stop. A vehicle needs `id, system, line, alongM, asOf, source, provenance`, `next {station, alongM, at}` and, for tails, `prev` (`packages/data/src/live/views.ts`).
- `place()` in `BayMap.tsx` has two branches (a network view, or Caltrain's timetable alone). `resolvePick`, the card and the glance read only the live view's vehicles.
- SacRT's trips have no train numbers and no service types. The 693 trips follow 10 timed patterns; the timetable file's budget is 60 KB gzip.
- Sacramento has no live view until WP48, so on its map every train is from the timetable.

## What to build

1. **Trips to vehicles:** a pure function from a region's trips, calendars and the time to the vehicles running now, each placed along its line between its last and next stop.
2. **The region's timetable on the map page:** fetched as data from `/sac/map/timetable.json`, for the systems the region says have a timetable.
3. **A third branch in `place()`:** timetable vehicles reach `setVehicles` with no live view; where a live view has a system's vehicles, they win.
4. **Picking a train:** the card, the glance and the "trains now" list show a timetable train: its line, where it is going ("to <station>"), its next stop and time, and that this is where the timetable puts it.
5. **The day's service:** the right calendar for today, holiday swaps included; outside the feed's dates the map draws no trains and says why.
6. **Docs, pictures, `pnpm verify`.**

## Rules that hold

- A timetable position is never shown as live. The words and the mark that say so are the ones the Bay already uses for a timetable position; write no new claim.
- No delay, no "on time", no track for a timetable train.
- Caltrain's path and the Bay's live vehicles are unchanged: the Bay's train tests pass with their expectations untouched.
- Figures swap at once and travel at most 8px; nothing loops but the Signal pulse; reduced motion has its twin.
- `/sac/map/` and `/map/` stay under 90 KB gzip first script; the timetable is never in a script.
- No test of a region's id or of `"sacrt"`: the path runs for any system the region says has a timetable.

## You own

- A new module under `apps/web/src/baymap/` for trips to vehicles, and its test; `place()` and the pick in `islands/BayMap.tsx`; `baymap/pane/{TrainsNow,Glance,Picked}.tsx`; `baymap/words.ts`; `baymap/network.ts › timetableVehicles`
- `pages/map/timetable.json.ts` and its Sacramento address
- `apps/web/e2e/map-region-trains.spec.ts` (new)
- `docs/map/trains.md`, `docs/handoff/scheduled-trains.md`, your row in `docs/roadmap.md`

Not yours: `baymap/lines/**` (WP47), `services/live/**` and the live client (WP48), the camera and the key (WP45's, now merged: change them only as this needs).

## Done when

- [ ] `pnpm verify` green; `pnpm qa:browser --routes /map/,/sac/map/ --at <a weekday noon inside the feed's dates>` green.
- [ ] Unit tests pin trips to vehicles: a weekday rush minute, a minute with no service, a train between two stops at the right fraction, a short trip that ends at its own last station, 2027-01-18, a day outside the feed.
- [ ] On `/sac/map/` at a fixed time the number of trains drawn equals the number the timetable has running; the test counts both.
- [ ] Picking a train shows its line, destination, next stop and the timetable's label; the glance and the list agree with it.
- [ ] Every Bay train spec passes untouched; before-and-after pictures of `/map/` at a fixed time in the PR.
- [ ] Axe clean with a train picked, both themes.
- [ ] Checked on a real phone on the PR's Pages preview.

PR titled "Map: trains from the schedule on a region's map".
