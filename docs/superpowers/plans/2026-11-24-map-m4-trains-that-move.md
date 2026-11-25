# Map M4: Trains That Move Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every system's trains are on the map, each mark saying how fresh and how sure its place is, moving along its line between reports; any of them can be picked; and a station's Area sheet lists the next departures of the systems it connects to.

**Architecture:** The map page switches from the `vehicles` topic to M2's `network` topic, which gives each train a line and a distance along it. Pure functions turn a vehicle and the page's clock into where to draw it, its halo and its tail; a small layer module draws all of them with MapLibre circle and line layers ten times a second, under M3's Caltrain chips. The Area sheet subscribes to `connections:<station>`.

**Tech Stack:** TypeScript, MapLibre GL JS 6 layers, the live client in `@caltrip/data`, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Trains: what a mark says, Picking a train, Area, Systems. The board `docs/design/map-rework/shots/08-what-the-marks-say.jpg` (and `mock/marks.html`, which moves) is the look. M2's plan, Tasks 5, 6 and 9, defines the views this reads; M3's plan, Tasks 6, 9 and 10, the layers, sheet and controller this extends.

## Global Constraints

- **What a mark says** (start values, each one named constant): just reported, a crisp dot and **one** ring that goes out and is gone; ageing, the dot with a still halo that widens with the report's age up to a cap at **3 minutes**; estimated only, a smaller dot with no hard edge, halo only; from the timetable alone, hollow; moving, a tail as long as the stretch covered in the last **30 seconds**; standing, no tail; picked, the one continuous Signal pulse (1.6 s).
- **Between reports** a train moves along its line toward its next stop so that it arrives at the expected time. It stops there if nothing new has come. **It never passes its next stop on its own.** A new report corrects it with a Glide of at most **600 ms**.
- **Reduced motion:** marks jump on each update; no ring, no pulse, no gliding. The picked train has a still ring and the word "Following" in the sheet.
- Nothing loops but the picked train's pulse. Figures (times, train numbers) never fade: they swap at once.
- Every row and mark says where its figure came from: "positions from 511", "estimated from BART's stop times", "from the timetable"; replayed data is labelled illustrative as now.
- Other systems' trains are drawn by the map (GPU layers), never as DOM nodes. Caltrain keeps its chips.
- The clock is the page's (`useNow`, which follows the service's clock), never `Date.now()`.
- The map page's first script stays at or under 70 KB gzip; this package's drawing code lives in the lazy chunk.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **The rider's device clock is wrong, or the service is replaying a recording.** Marks are placed by the page clock that follows the service, so a phone five minutes fast shows trains where they are, not five minutes ahead. Pinned in Tasks 1 and 7.
2. **The tab was hidden for ten minutes.** On return marks are at once where they should be; nothing sweeps across the map, and no ring fires for every train. Pinned in Tasks 1 and 3.
3. **A train is late and its next stop's time has passed with no new report.** It waits at that stop, its halo widening, and does not run on down the line. Pinned in Task 1.
4. **The stream drops, or the service is older than M2.** Marks keep their last place and age visibly while reconnecting; with no `network` topic at all the page falls back to Caltrain from `vehicles`, as M3 shipped. Pinned in Tasks 5 and 7.
5. **A vehicle names a line the page doesn't have** (the page's network file is a week older than the service's). It is skipped; the rest draw. Pinned in Task 3.

## File structure

| Path | Responsibility |
| --- | --- |
| `apps/web/src/baymap/moving.ts` | Where a vehicle is now; its halo, tail and correction |
| `apps/web/src/baymap/along.ts` | A point and a stretch of a line by distance along it |
| `apps/web/src/baymap/trainLayers.ts` (lazy) | The GPU layers and their ten-times-a-second update |
| `apps/web/src/baymap/words.ts`, `selection.ts`, `sheets.tsx` | System notes, another system's train, the live rows |
| `apps/web/src/baymap/server.ts`, `network.ts` | `lengthM` on the page's lines |
| `apps/web/src/islands/BayMap.tsx` | Subscribes to `network` and `connections:<station>` |
| `apps/web/src/baymap/style.ts` | The vehicle layers' paint |

---

### Task 1: Where a train is now

**Files:**
- Create: `apps/web/src/baymap/moving.ts`
- Test: `apps/web/src/baymap/moving.test.ts`

**Interfaces:**
- Consumes: `NetworkVehicle`, `NetworkStop` from `@caltrip/data/live/browser` (M2 Task 9).
- Produces:

```ts
export const HALO_CAP_S = 180;
export const TAIL_S = 30;
export const CORRECT_MS = 600;
export const MIN_SPEED = 0.5; // m/s: slower than this is standing

/** Metres along its line at `now` (ms, page clock): from alongM at asOf toward next.alongM, arriving at next.at. */
export function alongAt(v: NetworkVehicle, now: number): number;
/** Metres per second at `now`; 0 when standing, with no next stop, or once the next stop's time has passed. */
export function speedAt(v: NetworkVehicle, now: number): number;
/** The stretch covered in the last TAIL_S seconds as [fromM, toM], or null: standing, slower than MIN_SPEED, or no `prev` (a trip not yet seen to pass a stop). */
export function tailAt(v: NetworkVehicle, now: number): [number, number] | null;
/** 0 to 1: the report's age over HALO_CAP_S. Estimated and timetable marks return 1 (their halo doesn't vary). */
export function haloAt(v: NetworkVehicle, now: number): number;
/** A correction in progress: where to draw between the place it was drawn and its new place, `elapsed` ms after the report came. */
export function corrected(drawnM: number, targetM: number, elapsed: number, reduced: boolean): number;
/** True when this report should fire the ring: it is newer than the last one seen for this id, it is `reported`, and it is under 20 s old. */
export function isFresh(v: NetworkVehicle, lastAsOf: string | undefined, now: number): boolean;
```

- [ ] **Step 1: Write the failing tests** (a vehicle at 4,000 m, `asOf` T, next stop at 10,000 m at T+6 min, prev at 0 m at T−4 min):

```ts
it("moves toward its next stop to arrive on time", () => {
  expect(alongAt(V, T + 3 * MIN)).toBeCloseTo(7000, 0);
  expect(alongAt(V, T)).toBe(4000);
});
it("never passes its next stop", () => {
  expect(alongAt(V, T + 6 * MIN)).toBe(10000);
  expect(alongAt(V, T + 20 * MIN)).toBe(10000);
  expect(speedAt(V, T + 20 * MIN)).toBe(0);
});
it("a clock before the report draws it where it was reported", () => { expect(alongAt(V, T - 30_000)).toBe(4000); });
it("runs backward along the line when the next stop is behind it", () => {
  const r = { ...V, reverse: true, alongM: 6000, next: { station: "a", alongM: 0, at: iso(T + 6 * MIN) } };
  expect(alongAt(r, T + 3 * MIN)).toBeCloseTo(3000, 0);
});
it("standing, or with no next stop, it stays", () => {
  expect(alongAt({ ...V, standing: "millbrae" }, T + MIN)).toBe(4000);
  expect(alongAt({ ...V, next: undefined }, T + MIN)).toBe(4000);
});
it("a next stop whose time is before the report (a late train) stays put, not NaN", () => {
  const late = { ...V, next: { ...V.next!, at: iso(T - MIN) } };
  expect(alongAt(late, T + MIN)).toBe(4000);
});
it("the tail is the last 30 seconds of travel, behind the mark", () => {
  // 6,000 m in 360 s is 16.67 m/s: 500 m in 30 s
  const [from, to] = tailAt(V, T + 3 * MIN)!;
  expect(to).toBeCloseTo(7000, 0); expect(to - from).toBeCloseTo(500, 0);
});
it("no tail when standing, crawling, or not yet seen to pass a stop", () => {
  expect(tailAt({ ...V, standing: "x" }, T)).toBeNull();
  expect(tailAt({ ...V, prev: undefined }, T + MIN)).toBeNull();
  expect(tailAt({ ...V, next: { ...V.next!, at: iso(T + 10 * 3600_000) } }, T + MIN)).toBeNull(); // 0.17 m/s
});
it("the tail never starts before where the train was last seen to be", () => {
  expect(tailAt(V, T + 5_000)![0]).toBeGreaterThanOrEqual(4000 - 1); // 5 s after the report, the tail is 5 s long
});
it("the halo widens with age to a cap at 3 minutes", () => {
  expect([0, 90_000, 180_000, 600_000].map((d) => haloAt(V, T + d))).toEqual([0, 0.5, 1, 1]);
  expect(haloAt({ ...V, source: "estimated" }, T)).toBe(1);
});
it("a correction glides for at most 600 ms, and jumps under reduced motion", () => {
  expect(corrected(1000, 1300, 0, false)).toBe(1000);
  expect(corrected(1000, 1300, 600, false)).toBe(1300);
  expect(corrected(1000, 1300, 5000, false)).toBe(1300);
  expect(corrected(1000, 1300, 100, true)).toBe(1300);
});
it("a correction of more than 2 km jumps: that is a return from a hidden tab, not a train moving", () => {
  expect(corrected(1000, 9000, 100, false)).toBe(9000);
});
it("the ring fires once per new report, only for a reported place, only while it is new", () => {
  expect(isFresh(V, undefined, T + 2_000)).toBe(true);
  expect(isFresh(V, V.asOf, T + 2_000)).toBe(false);
  expect(isFresh(V, undefined, T + 10 * MIN)).toBe(false);          // back from a hidden tab
  expect(isFresh({ ...V, source: "estimated" }, undefined, T)).toBe(false);
});
```

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/web test -- moving`
- [ ] **Step 3: Implement.** The Glide's curve is the kit's (`easing.glide` from `@caltrip/ui`'s motion runtime).
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: where a train is between reports`

---

### Task 2: A point and a stretch of a line

**Files:**
- Create: `apps/web/src/baymap/along.ts`
- Modify: `apps/web/src/baymap/server.ts` (`PageLine` gains `lengthM: number`, copied from the network file)
- Test: `apps/web/src/baymap/along.test.ts`

**Interfaces:**
- Consumes: `distance`, `bearing` from `../map/geo`.
- Produces:

```ts
export interface Measured { shape: LngLat[]; at: number[] /* metres along, per point */; lengthM: number }
export function measure(shape: LngLat[]): Measured;
export function pointAt(m: Measured, alongM: number): { at: LngLat; bearing: number }; // clamped to the line
export function slice(m: Measured, fromM: number, toM: number): LngLat[];              // at least 2 points; in travel order when fromM > toM
```

- [ ] **Step 1: Write the failing tests**: `pointAt` halfway along a two-point line is its midpoint; before 0 and past the end it is the ends; `slice(m, 300, 900)` starts and ends on the interpolated points and keeps the vertices between; `slice(m, 900, 300)` is the same points reversed; and, over the committed network (`@caltrip/data/generated/network.json`), `measure(line.shape).lengthM` is within **0.5%** of every line's `lengthM` (the service measures the same shape; if this fails the page and the service disagree about where "4,000 m along" is, so stop and find out why).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: points and stretches along a line`

---

### Task 3: The layers

**Files:**
- Create: `apps/web/src/baymap/trainLayers.ts`
- Modify: `apps/web/src/baymap/style.ts` (export `vehiclePaint(theme)`), `apps/web/src/baymap/controller.ts` (`setVehicles`)
- Test: `apps/web/src/baymap/trainLayers.test.ts`, `style.test.ts`

**Interfaces:**
- Consumes: `alongAt`, `tailAt`, `haloAt`, `corrected`, `isFresh`; `measure`, `pointAt`, `slice`; `LAYER.vehicleSlot`; `PageNetwork`; `SystemsOn`.
- Produces:

```ts
export const VEHICLE_LAYERS = ["vehicle-tails", "vehicle-halos", "vehicle-dots", "vehicle-rings", "vehicle-picked"] as const; // bottom to top, all before LAYER.vehicleSlot
export const FRAME_MS = 100;
export interface DrawnVehicle { id: string; system: SystemId; at: LngLat; bearing: number; alongM: number; halo: number; source: PositionSourceKind; standing: boolean; picked: boolean }
/** One frame, as data: what to draw for these vehicles at `now`. Pure. Vehicles on a line the page doesn't have, or of a system that is off, are left out. */
export function frame(vehicles: NetworkVehicle[], lines: Map<string, Measured>, on: SystemsOn, picked: string | null, now: number, state: FrameState, reduced: boolean): { drawn: DrawnVehicle[]; tails: { id: string; system: SystemId; line: LngLat[] }[]; rings: { id: string; at: LngLat; system: SystemId; t: number /* 0 to 1 */ }[] };
export interface FrameState { /* per id: last asOf seen, where it was last drawn, when its correction began, when its ring began */ }
export function newFrameState(): FrameState;
/** Adds the five layers and two sources, and starts the timer. Paused while the document is hidden. */
export function addTrainLayers(map: import("maplibre-gl").Map, o: { lines: Map<string, Measured>; theme: Theme; reduced: boolean; clock(): number; onPick(id: string): void }): { set(vehicles: NetworkVehicle[], on: SystemsOn, picked: string | null): void; setTheme(t: Theme): void; positions(): DrawnVehicle[]; remove(): void };
```

- The controller gains `setVehicles(vehicles: NetworkVehicle[], picked: string | null): void` and passes Caltrain's entries from `positions()` to its chip markers each frame, so a chip rides its dot. `setTrains` stays for the fallback.
- Paint: dots 6px radius in the system's colour (Caltrain `ink`) with a 2.5px `surface` stroke; `estimated` 4px, no stroke, blurred edge; `timetable` `surface` fill with a 2px stroke in the system's colour. Halos: radius 6px plus `halo × 12` px, opacity 0.2. Tails: 10px wide, a `line-gradient` from transparent at the far end to 55% of the system's colour at the mark (the source needs `lineMetrics: true`). The ring: radius from 6px to 22px and opacity from 0.9 to 0 over 1.4 s, once. The picked pulse: the Signal values from `motion.json` (1.6 s), the only loop. Under reduced motion there are no ring features and the picked ring is still.
- A tap on `vehicle-dots` calls `onPick(id)`; the hit area is at least 44px (query a 22px box round the tap and take the nearest).

- [ ] **Step 1: Write the failing tests** for `frame` (pure):

```ts
it("places each vehicle on its line and leaves out lines the page doesn't have", () => { /* 3 vehicles, one on "bart:gone": drawn has 2 */ });
it("leaves out systems that are switched off", () => { /* on.bart false */ });
it("a new report starts one ring and it is gone after 1.4 s", () => { /* frames at +0, +700, +1500 ms: rings t 0, 0.5, none */ });
it("returning from a hidden tab starts no rings and jumps every mark", () => { /* frames at T and T+10 min with new reports: rings empty; drawn.alongM equals alongAt, no easing */ });
it("a correction eases from where the mark was drawn", () => { /* report moves it 300 m: at +300 ms it is between */ });
it("reduced motion: no rings, no easing", …);
it("a standing train has no tail; a moving one has one ending at the mark", …);
it("the picked vehicle is flagged, whatever its system", …);
it("300 vehicles take under 4 ms a frame", () => { /* performance.now() round 50 frames; the median */ });
```

and in `style.test.ts`: with the vehicle layers added the style still validates and `slot-vehicles` is still last.

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** The timer is `requestAnimationFrame` throttled to `FRAME_MS`; it stops on `visibilitychange` to hidden and on return runs one frame flagged as a jump.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: halo, tail and ring layers for every train`

---

### Task 4: Words for systems and other systems' trains

**Files:**
- Modify: `apps/web/src/baymap/words.ts`, `apps/web/src/baymap/selection.ts`, `apps/web/src/baymap/sheets.tsx`
- Test: `words.test.ts`, `selection.test.ts`, `sheets.test.tsx`

**Interfaces:**
- Produces:

```ts
// words.ts
/** A system's row: "38 trains · estimated from BART's stop times", "12 trains · positions from 511", "No live data right now", "Replayed recording, illustrative". */
export function systemNote(s: NetworkSystemStatus): string;
/** "reported 40 seconds ago" | "estimated from BART's stop times" | "estimated from 511's stop times" | "from the timetable" */
export function howKnownNet(v: NetworkVehicle, feed: string, now: number): string;
/** One line for another system's picked train: "BART to Antioch · next stop Millbrae at 6:41 PM · estimated from BART's stop times" */
export function otherTrainSaid(v: NetworkVehicle, stationName: (id: string) => string | undefined, feed: string, now: number): string;

// selection.ts
export type Picked = { kind: "none" } | { kind: "train"; train: MapVehicle; net?: NetworkVehicle } | { kind: "other"; vehicle: NetworkVehicle } | { kind: "missing"; id: string };
export function resolvePick(id: string | null, trains: MapVehicle[], net?: NetworkVehicle[]): Picked;
```

- `BaySheet` takes `status?: NetworkSystemStatus[]` and uses `systemNote` for each row (M3's placeholder note goes). The Trains key's words gain their sources. `PickedCard` handles `other`: the one line, a close button ("Stop following this train"), no link. Under reduced motion the picked card's heading is prefixed "Following".
- A destination or next stop the feed doesn't give is left out of the sentence, not written as "unknown".

- [ ] **Step 1: Write the failing tests**: each `systemNote` wording, including a stale system and one with `positions: "none"`; `otherTrainSaid` with and without a destination and next stop; `resolvePick("bart:123", [], NET)` is `other`; `resolvePick("bart:gone", [], NET)` is `missing`; the sheet shows BART's row as "38 trains · estimated from BART's stop times"; the picked card for `other` has no link and one close button.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: every system's trains in words; pick any of them`

---

### Task 5: Wire the island to the network view

**Files:**
- Modify: `apps/web/src/islands/BayMap.tsx`, `apps/web/src/baymap/network.ts`
- Test: `apps/web/src/baymap/network.test.ts`

**Interfaces:**
- Consumes: `useLive<NetworkView>("network")`, `useLive<VehiclesView>("vehicles")`, `useNow`; `timetableFeed` for a train's service and direction by number.
- Produces: `export function caltrainFrom(net: NetworkVehicle[], feed: TimetableFeed, corridor: Corridor): MapVehicle[]` in `network.ts`: the Caltrain entries as the list, chips and words already read them (service and direction looked up by train number in the timetable slice; `between` and `fraction` from the vehicle's `prev`, `next` and `alongM`).

Rules:
- While `network` is live or reconnecting, the page draws from it and does not open `vehicles`.
- If `network` answers `not-found` (a service older than M2), the page subscribes to `vehicles` and behaves as M3 shipped. Other systems' rows then read "No live data right now".
- While reconnecting, the last view keeps being drawn: marks advance to their next stops and wait, halos widen.
- `positionsNote` is given `network.everySeconds`.

- [ ] **Step 1: Write the failing tests** for `caltrainFrom`: a vehicle between two stops gives `between` and a `fraction` matching its `alongM`; a standing one gives `between: [a, a]`; a train number missing from the timetable slice is kept with service `local` and is still listed.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement and wire.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test && pnpm build && pnpm check`. Expected: PASS; script size still within 70 KB.
- [ ] **Step 5: Commit** `map: trains from the network view`

---

### Task 6: Live departures in the Area sheet

**Files:**
- Create: `apps/web/src/baymap/ConnectionsLive.tsx`
- Modify: `apps/web/src/baymap/sheets.tsx` (fills `AreaSheet`'s `live` slot), `apps/web/src/islands/BayMap.tsx`, `apps/web/src/baymap/BayMap.module.css`
- Test: `apps/web/src/baymap/connections-live.test.tsx`

**Interfaces:**
- Consumes: `useLive<ConnectionsView>(\`connections:${station}\`)` while a station is snapped or the Area page is open; kit `Provenance`, `TimeDisplay`.
- Produces: `export function ConnectionsLive(p: { view: ConnectionsView | null; status: LiveStatus; now: number }): JSX.Element | null`.

What it shows, per connecting system, in the view's order: a heading (the system's name and its station's, "BART · Millbrae"); up to four rows, each a swatch in the line's colour beside the line's name (colour never alone), the destination where there is one, the time (`--ct-font-mono`, tabular) and "in 4 min"; and one source line for the system: "Live from 511", "Estimated from BART's stop times" or "From the timetable" (a system mixing live and timetable rows marks the timetable rows with the word "timetable"). A silent system shows its note ("No live times right now") in place of rows. A station with no connecting systems renders nothing. While the view hasn't arrived, a `Skeleton` of two rows per system named in `interchanges`.

- [ ] **Step 1: Write the failing tests**: four rows in time order with their line names; the minutes are whole and never negative (a departure 20 s ago reads "now" and is gone in the next view); "No live times right now" for a stale BART; nothing for a station with `systems: []`; the source line per system; a timetable row among live ones carries the word.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: next departures of connecting systems in the Area sheet`

---

### Task 7: Browser tests, docs, verify

**Files:**
- Create: `apps/web/e2e/map-trains.spec.ts`, `apps/web/e2e/fixtures/network.json`, `apps/web/e2e/fixtures/connections-millbrae.json` (saved from `pnpm live:dev`: `curl -s localhost:8787/now/network`, `…/now/connections/millbrae`)
- Modify: `apps/web/e2e/map-chrome.spec.ts`, `docs/map.md`, `docs/handoff/trains-that-move.md` (new)

The browser tests give the page its live data with `routeLive` from `apps/web/e2e/live.ts` (M3 Task 12): `routeLive(page, { network, "connections/millbrae": connections })`. A built site ignores replays, so after saving each fixture set its `source` to `511` and every `provenance` to `live`; it is test data and is never served. Install the page clock at the fixture's `asOf` (`page.clock.install`) so its times are current. The config's default is reduced motion: the tests about movement say `test.use({ reducedMotion: "no-preference" })`.

- [ ] **Step 1: Write the tests.**

```ts
test("every on system has marks, and a switched-off system has none", …);       // count features in vehicle-dots by system through window.__caltripMap
test("marks move between reports without a new report", …);                      // two reads 3 s apart of positions(): a moving train's alongM grew; a standing one's did not
test("a device clock five minutes fast draws the same picture", …);              // the page clock installed 5 min ahead of the fixture's asOf, the response's Date header at asOf: each mark within 50 m of where the on-time run drew it
test("under reduced motion marks hold still between reports and nothing pulses", …);
test("tapping another system's train picks it: the address, one line in the sheet, a close button", …);
test("a Caltrain chip rides its dot", …);                                         // the chip's box is within 14px of its vehicle's projected point
test("the Area sheet at Millbrae lists BART's next departures with their source", …);
test("with the network topic missing, Caltrain still draws from vehicles", …);   // routeLive with a vehicles view only, and network answered 404
test("no control is covered with 200 marks on the map", …);                      // the map-chrome overlap check, run with the fixture
```

- [ ] **Step 2: Run** `pnpm --filter @caltrip/web e2e`. Expected: PASS at 390×844 and 1440×900.
- [ ] **Step 3: Accessibility and screenshots** as M3 Task 12 Step 4, on `/map/` and `/map/millbrae/` with marks drawn.
- [ ] **Step 4: Check against the real service** on the PR's Pages preview (it reads `caltrip-live.fly.dev`): BART and VTA marks present during service hours, a picked train pulsing, Millbrae's sheet listing BART. Compare one Caltrain train's place on the map with its Ride page.
- [ ] **Step 5: Write the docs and handoff**, with the final value of each *start* constant, then `pnpm build && pnpm check`. Expected: PASS.
- [ ] **Step 6: Commit** `map: browser tests, docs and handoff for moving trains`

## Self-check before the PR

- `grep -rn "Date.now()" apps/web/src/baymap` returns nothing in drawing or placing code.
- With `prefers-reduced-motion: reduce`, nothing on the map animates.
- No DOM node is created per non-Caltrain train (`document.querySelectorAll("[data-vehicle]").length` equals the number of Caltrain trains).
