# Map M5: Station States Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Station view's schematic is clean at every size and shows a train only while one is really arriving, at the platform or leaving, with a banner that says which.

**Architecture:** One pure function decides, from the station's live departures, the page's clock and whether 511's position says a train is stopped here, which of three states each train is in. The kit's `PlatformPlan` is redrawn and learns those states and a banner. The live service adds one optional field, the expected arrival, to each departure so "arriving" and "at the platform" can be told apart.

**Tech Stack:** TypeScript, the kit (`packages/ui`, React 18 and 19), Go (`services/live/internal/merge`), Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Station, Kit. The storyboard `docs/design/map-rework/shots/07-station-states.jpg` (and `mock/station.html`) is the look.

## Global Constraints

- **A train is drawn only while one of three states is true** (start values, each one named constant): **Now arriving** from **60 s** before the expected arrival; **At the platform** from arrival to the expected departure; **Now departing** for **30 s** after departure.
- **The timetable alone never puts a train at the platform.** A departure counts only when its time is 511's (`provenance` other than `schedule`). With no live data there is no train on the plan and no banner.
- **If 511's position says the train is stopped at this station, that wins** over the times.
- The states run on the page's clock (`useNow`, which follows the service's clock), ticking every second on this view, and each update corrects them.
- The banner's dot is the Signal pulse (1.6 s): with the picked train's pulse on the map, the only two things that loop. **The words don't blink.** Under reduced motion the dot is still and trains appear and leave at once.
- Figures (train numbers, times, tracks) never fade: they swap at once and travel at most 8px, except the train's own pill, which travels as the train.
- North is to the right on the plan, as now. No agency logo. Colour never carries a state alone: each state has its words.
- React 18 and 19 compatible. Don't republish the Design System.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **A train held at the platform past its departure time** (511's time passes, the train hasn't moved). While 511's position says it is stopped here it stays "At the platform"; it does not flip to "Now departing" and vanish. Pinned in Task 2.
2. **511 gives a departure time but no arrival time.** The train is "Now arriving" until its departure time and then "Now departing"; it is "At the platform" only if its position says so. Never a negative or zero-length state that flickers. Pinned in Task 2.
3. **Two trains of one direction close together**, or one in each direction at once. One train per track is drawn, the earlier first; both directions can show, each with its banner line. Pinned in Task 2.
4. **The live stream drops while a train is at the platform.** The view goes stale as the rest of the app does; once stale, no train and no banner (a stale time can't claim a train is there). Pinned in Tasks 2 and 4.
5. **A screen reader on the Station view.** It hears each state once, when it changes, not every second. Pinned in Task 3.

## File structure

| Path | Responsibility |
| --- | --- |
| `services/live/internal/merge/types.go`, `merge.go` | `arrivesAt` on a departure |
| `packages/data/src/live/views.ts` | The same field in the client |
| `apps/web/src/baymap/platform.ts` | Which state each train is in, and the banner's words |
| `packages/ui/src/components/PlatformPlan/` | The redraw, the states, the banner |
| `apps/web/src/baymap/station.tsx` | The Station view, wired |

---

### Task 1: The expected arrival, from the service

**Files:**
- Modify: `services/live/internal/merge/types.go`, `merge.go`, `merge_test.go`, `packages/data/src/live/views.ts`, the test file that covers `normalizeDeparture`

**Interfaces:**
- Produces: `merge.Departure.ArrivesAt *time.Time` (`json:"arrivesAt,omitempty"`): 511's expected arrival at this station for this train. Absent when 511 gives no arrival event for the stop, and at a train's first stop. Never filled from the timetable. In TypeScript, `LiveDeparture.arrivesAt?: string`. Nothing else on the wire changes.

- [ ] **Step 1: Write the failing tests.**

```go
func TestDepartureCarries511sArrival(t *testing.T)   // a stop update with arrival 18:38:10 and departure 18:39:00: ArrivesAt == 18:38:10, ExpectedAt == 18:39:00
func TestNoArrivalEventNoArrivesAt(t *testing.T)     // departure event only: ArrivesAt nil
func TestScheduleOnlyHasNoArrivesAt(t *testing.T)    // no trip update for the train: ArrivesAt nil, Provenance schedule
func TestFirstStopHasNoArrivesAt(t *testing.T)
```

and in TypeScript: `normalizeDeparture` keeps `arrivesAt` when present and leaves it undefined when absent.

- [ ] **Step 2: Run and see them fail.** `cd services/live && go test ./internal/merge/ -run Arriv` and `pnpm --filter @caltrip/data test -- live`
- [ ] **Step 3: Implement.** The run's stop info already holds 511's arrival event (it is what the delay is measured against); carry its instant out.
- [ ] **Step 4: Run** `pnpm live:test && pnpm --filter @caltrip/data check`. Expected: PASS.
- [ ] **Step 5: Commit** `live: a departure carries 511's expected arrival`

---

### Task 2: Which state a train is in

**Files:**
- Create: `apps/web/src/baymap/platform.ts`
- Test: `apps/web/src/baymap/platform.test.ts`

**Interfaces:**
- Consumes: `LiveDeparture` from `@caltrip/data/live/browser`; `formatClock` from `../map/format`; `SERVICE_NAME` from `../map/model`.
- Produces:

```ts
export const ARRIVING_S = 60;
export const DEPARTING_S = 30;
export const NEXT_WITHIN_MIN = 60;
export type PlatformKind = "arriving" | "at-platform" | "departing";
export interface PlatformTrain { train: string; service: Service; direction: "nb" | "sb"; kind: PlatformKind; arrivesAt: number; departsAt: number; byPosition: boolean }
export interface NextTrain { train: string; service: Service; direction: "nb" | "sb"; inMinutes: number; live: boolean }

/** The trains to draw now: at most one per direction, the earlier first. `standing` is the trains 511's position says are stopped at this station. `stale` views give none. */
export function platformTrains(departures: LiveDeparture[], now: number, standing: ReadonlySet<string>, stale: boolean): PlatformTrain[];
/** For each direction with no train in a state: its next departure within NEXT_WITHIN_MIN, live or scheduled. */
export function nextTrains(departures: LiveDeparture[], now: number, drawn: PlatformTrain[]): NextTrain[];
export const STATE_WORDS: Record<PlatformKind, string>; // "Now arriving", "At the platform", "Now departing"
/** "Now arriving · Express 522 · southbound platform" | "At the platform · Express 522 · boards now, leaves 6:39 PM" | "Now departing · Express 522 · next stop Mountain View" */
export function bannerText(t: PlatformTrain, o: { platform: string; nextStop?: string }): string;
/** The status word for a row of the departures list, or null when the train is in none of the three states. */
export function rowStatus(train: string, drawn: PlatformTrain[]): string | null;
```

Rules:
- A departure counts when `provenance !== "schedule"`, it isn't cancelled, and it has `expectedAt`. Its arrival is `arrivesAt` when present, else its `expectedAt`.
- `arriving`: arrival − 60 s ≤ now < arrival. `at-platform`: arrival ≤ now < departure. `departing`: departure ≤ now < departure + 30 s.
- A train in `standing` is `at-platform` with `byPosition: true`, whatever its times, for as long as it is in the set.
- With no next stop known, the departing banner ends at the train ("Now departing · Express 522").
- `platform` is the track's label where the plan has one ("southbound platform"), else "track 2".

- [ ] **Step 1: Write the failing tests** (a departure with arrival A and departure D = A + 50 s):

```ts
it("walks the three states at the seconds the design gives", () => {
  const at = (t: number) => platformTrains([DEP], t, NONE, false)[0]?.kind;
  expect([A - 61_000, A - 60_000, A - 1, A, D - 1, D, D + 29_999, D + 30_000].map(at))
    .toEqual([undefined, "arriving", "arriving", "at-platform", "at-platform", "departing", "departing", undefined]);
});
it("the timetable alone never draws a train", () => {
  expect(platformTrains([{ ...DEP, provenance: "schedule", expectedAt: undefined }], A, NONE, false)).toEqual([]);
});
it("a stale view draws none", () => { expect(platformTrains([DEP], A, NONE, true)).toEqual([]); });
it("a cancelled train is never drawn", …);
it("with no arrival time it is arriving until it departs, then departing", () => {
  const d = { ...DEP, arrivesAt: undefined };
  expect([D - 60_000, D - 1, D, D + 30_000].map((t) => platformTrains([d], t, NONE, false)[0]?.kind)).toEqual(["arriving", "arriving", "departing", undefined]);
});
it("stopped here by position wins over the times, before and after them", () => {
  for (const t of [A - 5 * 60_000, D + 5 * 60_000]) expect(platformTrains([DEP], t, new Set(["522"]), false)[0]).toMatchObject({ kind: "at-platform", byPosition: true });
});
it("one train per direction, the earlier; both directions can show", () => {
  const out = platformTrains([SB_1, SB_2_30s_LATER, NB], A, NONE, false);
  expect(out.map((t) => [t.direction, t.train])).toEqual([["sb", SB_1.train], ["nb", NB.train]]);
});
it("the other track shows its next train, and says when it is only scheduled", () => {
  expect(nextTrains([DEP, NB_IN_13_MIN_SCHEDULED], A, platformTrains([DEP], A, NONE, false))).toEqual([{ train: NB.train, service: "local", direction: "nb", inMinutes: 13, live: false }]);
});
it("no next train beyond an hour", …);
it("says each state in the design's words", () => {
  expect(bannerText({ ...T, kind: "arriving" }, { platform: "southbound platform" })).toBe("Now arriving · Express 522 · southbound platform");
  expect(bannerText({ ...T, kind: "at-platform", departsAt: at("18:39") }, { platform: "southbound platform" })).toBe("At the platform · Express 522 · boards now, leaves 6:39 PM");
  expect(bannerText({ ...T, kind: "departing" }, { platform: "x", nextStop: "Mountain View" })).toBe("Now departing · Express 522 · next stop Mountain View");
  expect(bannerText({ ...T, kind: "departing" }, { platform: "x" })).toBe("Now departing · Express 522");
});
```

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/web test -- platform`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: the three states of a train at a station`

---

### Task 3: PlatformPlan, redrawn, with the states and the banner

**Files:**
- Modify: `packages/ui/src/components/PlatformPlan/PlatformPlan.tsx`, `PlatformPlan.module.css`, `README.md`, `preview.html`, `packages/ui/src/components/motion.css` (only if a keyframe is missing; the verbs exist)
- Test: `packages/ui/test/platformplan.test.tsx` (new)

**Interfaces:**
- Produces (additions; every existing prop keeps working):

```ts
export type PlatformPlanTrain = {
  number: string | number; service: Service; track: number; direction?: "nb" | "sb";
  /** "boarding" and "departed" are the old names for "at-platform" and "departing" and are still accepted. */
  status: "arriving" | "at-platform" | "departing" | "next" | "boarding" | "departed";
  /** For "next": "in 13 min", "in 13 min, scheduled". */
  note?: string;
};
export type PlatformPlanBanner = { state: "arriving" | "at-platform" | "departing"; text: string };
export type PlatformPlanProps = /* as now */ & { banners?: PlatformPlanBanner[] };
```

Drawing (the storyboard is the reference; the owner found today's plan rough):
- All vector, no raster or pattern images. Tracks are two rails with ties; platforms are labelled slabs; track names sit in a gutter at the left; landmarks, the tunnel, closed tracks and closed platforms as now.
- Crisp at 320, 390 and 720px wide in both themes: horizontal and vertical strokes land on whole pixels at 1×, text is never under 11px.
- A train is a pill with its number (`--ct-font-mono`, tabular) and the service's colour and word.
  - `arriving`: comes in from its approach end with **Arrive** (it brakes to a stop short of the platform's middle).
  - `at-platform`: at the platform's middle, with a boarding edge drawn on the platform side.
  - `departing`: leaves by the far end with **Depart** (slow off the mark) and is gone.
  - `next`: a dashed outline at the approach end with the number and its `note`. It doesn't move.
  - The number rides the pill; nothing fades in or out. Under reduced motion each state is drawn in place and a departing train is simply absent after its 30 s.
- `banners` render under the plan in one `role="status"` region (`aria-live="polite"`, `aria-atomic="false"`): each is the Signal dot, then the text. The text changes only when its state does, so it is announced once.
- The plan's accessible description names each drawn train and its state in words, as it does now for boarding and arriving.

- [ ] **Step 1: Write the failing tests.**

```tsx
it("draws no train and no banner when given none", () => { /* no [data-train], no role=status content */ });
it("each state has its own drawing and its words", () => {
  for (const status of ["arriving", "at-platform", "departing", "next"] as const) { /* [data-train][data-status=…] exists; the description contains the state's words */ }
});
it("the old names still work", () => { /* status "boarding" renders data-status="at-platform"; "departed" → "departing" */ });
it("a next train is dashed and carries its note", () => { /* text "in 13 min, scheduled" */ });
it("banners are one polite status region; the dot is decorative", () => {
  const { getByRole } = render(<PlatformPlan {...P} banners={[{ state: "arriving", text: "Now arriving · Express 522 · southbound platform" }]} />);
  expect(getByRole("status").textContent).toContain("Now arriving · Express 522");
  expect(getByRole("status").querySelector("[data-dot]")?.getAttribute("aria-hidden")).toBe("true");
});
it("re-rendering with the same banner text does not replace its node", () => { /* the same DOM node before and after rerender: nothing for a screen reader to re-announce */ });
it("northbound is the mirror image of southbound", () => { /* an arriving nb train's x is left of centre, sb right */ });
it("no element uses a raster image or an SVG pattern", () => { /* no <image>, <pattern>, or url(data:image */ });
```

Add to `packages/ui/test/keyframes.test.ts` (or the motion CSS test beside it): every animation `PlatformPlan.module.css` uses has a `prefers-reduced-motion` twin, and the only `infinite` one is the banner dot's Signal.

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/ui test -- platformplan`
- [ ] **Step 3: Implement the redraw**, then update the README (the first sentence stays the summary; document the states and `banners`) and `preview.html` (one card showing the three states and a `next`, with a control to step through them).
- [ ] **Step 4: Run** `pnpm --filter @caltrip/ui check && pnpm ds:build`. Expected: PASS.
- [ ] **Step 5: Look at it.** Screenshot the preview at 320, 390 and 720px wide, light and dark, and compare with `07-station-states.jpg`. Fix what is rough before going on.
- [ ] **Step 6: Commit** `kit: PlatformPlan redrawn, with arriving, at the platform and departing`

---

### Task 4: The Station view, wired

**Files:**
- Modify: `apps/web/src/baymap/station.tsx`, `apps/web/src/baymap/BayMap.module.css`
- Test: `apps/web/src/baymap/station.test.tsx`

**Interfaces:**
- Consumes: `platformTrains`, `nextTrains`, `bannerText`, `rowStatus`; `useLive(station.id)` (the station view), `useLive<NetworkView>("network")` for the standing flag, `useNow(live, 1000)`; the timetable slice for a train's next stop after this station; `stationPlan`'s layout (tracks, platforms, labels) as now.
- Produces: `StationView` (M3's export) now draws from `platformTrains`. The old placing by `between` and `fraction` thresholds in `stationPlan` goes.

Rules:
- `standing` is the Caltrain vehicles in the `network` view whose `standing` is this station. If that topic isn't there, the set is empty and the times alone decide.
- A train's track is the live departure's track where 511 gives one, else the direction's platform (`BY_DIRECTION`), as now.
- The departures list below the plan keeps its rows and gains the state's words on the row of a drawn train ("Now arriving"), in place of the minutes.
- A stale view (`stale` in its header, or the stream in fallback) shows the plan with no trains and no banner, and the app's usual stale line.
- In scenario mode (the fixture), trains drawn are labelled illustrative as now.

- [ ] **Step 1: Write the failing tests** (rendered with the live hooks stubbed):

```tsx
it("an arriving train is on the plan with its banner, and its row says Now arriving", …);
it("with only scheduled departures there is no train and no banner, and the next train is outlined", …);
it("a train 511's position says is stopped here is at the platform even past its time", …);
it("a stale view shows no train and no banner", …);
it("without the network topic the times alone decide", …);
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test && pnpm build && pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit** `map: the Station view shows a train only when one is there`

---

### Task 5: Browser test, docs, verify

**Files:**
- Create: `apps/web/e2e/map-station.spec.ts`, `docs/handoff/station-states.md`
- Modify: `docs/map.md` › Station, `docs/kit.md` › PlatformPlan

- [ ] **Step 1: Write the browser test.** With `routeLive` from `apps/web/e2e/live.ts` (M3 Task 12), give the page a `station/palo-alto` view built in the test (`source: "511"`, `provenance: "live"`) with one southbound train arriving 20 s after `EVENING` and departing 50 s after that, and the next northbound in 13 minutes from the timetable. With `page.clock.install({ time: EVENING })`, and `test.use({ reducedMotion: "no-preference" })` except in the reduced-motion test:

```ts
test("arriving, then at the platform, then departing, then gone", …);   // fastForward 0, 25 s, 75 s, 110 s: the banner's text at each; the pill present then absent
test("the banner's words never blink", …);                                // the text node's computed animation-name is none
test("under reduced motion the dot is still and the train is drawn in place", …);
test("with no live data: no train, no banner, and no claim that one is there", …); // routeLive(page) with no views
test("nothing overlaps at 390×844 and 1440×900 in any of the three states", …);    // the map-chrome overlap helper
```

- [ ] **Step 2: Run** `pnpm --filter @caltrip/web e2e`. Expected: PASS.
- [ ] **Step 3: Accessibility and screenshots**: `@axe-core/playwright` (WCAG 2.2 A and AA) on `/map/palo-alto/platforms/` in each state, at both sizes, light and dark, with Archivo loaded.
- [ ] **Step 4: Check against the real service** on the PR's Pages preview: open a busy station (Palo Alto, Millbrae) and watch one train through. Note in the handoff that a train ending its run at a terminus isn't in a station's departures and so isn't drawn arriving there.
- [ ] **Step 5: Docs and handoff**, then `pnpm build && pnpm check && pnpm ds:build`. Expected: PASS.
- [ ] **Step 6: Commit** `map: browser test, docs and handoff for station states`

## Self-check before the PR

- `ARRIVING_S` and `DEPARTING_S` are the only places 60 and 30 appear.
- `git diff main -- services/live/internal/merge/types.go` adds one field and nothing else.
- The kit change is its own commit with README and preview; the Design System was not republished.
