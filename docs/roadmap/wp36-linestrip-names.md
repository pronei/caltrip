# WP36 The line strip names more stations when it has the room

Labels: `kit`, `a11y`. Branch: `thread/linestrip-names` from `main`. Agent: any, the cheapest. Issue: #286.

You are one thread doing one small thing in the kit. Now's line at a glance is about to be drawn twice as wide (WP34), and the kit's LineStrip names three stations whatever its width: the rider's two and Gilroy. Read `CLAUDE.md`, the LineStrip's `README.md` (it is its spec), board 1 in [`docs/design/now-systems/`](../design/now-systems/README.md) (1,144px of strip, three names), and the plan at the foot of this file: one task, with the file, the lines and the tests.

**Depends on:** nothing unmerged. WP33, WP34 and WP35 run beside you and touch none of your files.

## What to build

Express stops join the end of the list of labels the strip tries to place, after an alert's words, the rider's stations, the terminals and "Your trip". What has no room is left off, as now.

## You own

- `packages/ui/src/components/LineStrip/` and `packages/ui/test/linestrip.test.tsx`
- your row in `docs/roadmap.md`

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green.
- [ ] `linestrip.test.tsx`: at 1144 the strip names Mountain View and San Jose Diridon beside San Francisco, Palo Alto and Gilroy, names nothing that isn't Express, the rider's or a terminal, and names no station twice; at 560 every name drawn today is still drawn; an alert's words still come first; no two labels in a row touch at 560, 900 and 1144. Every test already in the file is still green.
- [ ] The strip's box is the same height, and what a screen reader hears is unchanged.
- [ ] The preview has an instance at 1144px; the README says Express stops are named when there is room.

PR titled "LineStrip: Express stops are named when there is room". Don't republish the Design System.

## Plan

One commit per task, in order; a step is one action with a result you can check. Paths are given by name, not line: three other threads are editing beside you.

**Goal:** Given more width, the kit's LineStrip names as many Express stops as fit, where today it names three stations at any width.

**Architecture:** The strip already places its labels greedily, in priority order, over two rows (`placeLabels`, `LineStrip.tsx`). Express stops join the end of that list, so everything that is named today keeps its place and they take what room is left.

**Tech Stack:** TypeScript, the kit (`packages/ui`, React 18 and 19), Vitest (jsdom).

**Design:** [`docs/roadmap/now-systems.md`](now-systems.md) › The line at a glance. Board 1 (`docs/design/now-systems/1-Main.png`) shows the fault: 1,144px of strip and three names.

## Global Constraints

- The order of who gets room does not change: an alert's words, the rider's two stations, the two terminals, "Your trip", and only then Express stops.
- No two labels in a row touch: 8px between them, as now.
- A name that is not drawn is still in the hidden list and on the station's link; nothing a screen reader hears changes.
- The strip's box keeps its height (`LINE_STRIP_HEIGHT`, `packages/ui/src/components/LineStrip/height.ts`): Now reserves it.
- Yours: `packages/ui/src/components/LineStrip/` and `packages/ui/test/linestrip.test.tsx`. Nothing in `apps/web`.

## Review Focus

- **Today's width.** At 560px (Now before WP34 merges) the strip must still read cleanly: an Express name may appear where there is room, but never at the cost of a name drawn today.
- **A trip that ends at Express stops.** San Francisco to Palo Alto are both Express: neither may be named twice.
- **A crowded stretch.** Millbrae, San Mateo, Hillsdale and Redwood City are close together; whichever don't fit are simply left off, with no leader line to nothing.
- **Every Express stop already named** (a width so large they all fit): the list ends, nothing else is added.

---

### Task 1: Express stops take the room that is left

**Files:**
- Modify: `packages/ui/src/components/LineStrip/LineStrip.tsx`, `README.md`, `preview.html`
- Test: `packages/ui/test/linestrip.test.tsx`
- Modify: `docs/roadmap.md` (take WP36's row out of Open packages)

- [ ] **Step 1: Write the failing tests.** Use the thirty stations and offsets in `LineStrip/preview.html` (the test file's own list is shorter; add the full one as `line30`), render with `width` and read the drawn names by their `n-<id>` labels as the tests already there do ("draws timetable positions hollow and live ones solid, and names the rider's trip"; "the alert's label takes its place before the rider's station name").

```tsx
const names = (width: number, extra = {}) => drawnNames(<LineStrip stations={line30} trip={{ from: "san-francisco", to: "palo-alto" }} width={width} {...extra} />);
it("at 1144 names Express stops beyond the trip", () => {
  const n = names(1144);
  for (const s of ["San Francisco", "Palo Alto", "Gilroy", "Mountain View", "San Jose Diridon"]) expect(n).toContain(s);
  expect(n.length).toBeGreaterThan(5);
  expect(n.filter((s) => s === "Palo Alto")).toHaveLength(1);
});
it("names no stop that is not Express, the rider's or a terminal", () => {
  expect(names(1144)).not.toContain("Bayshore");
});
it("at 560 keeps every name it draws today", () => {
  for (const s of ["San Francisco", "Palo Alto", "Gilroy"]) expect(names(560)).toContain(s);
});
it("an alert still takes its place before any Express stop", () => {
  expect(drawnAlerts(1144, { alerts: [{ stationId: "sunnyvale", label: "Delays" }] })).toContain("Delays");
});
it("no two labels in a row overlap, at 560, 900 and 1144", () => {
  // for each width: each row's labels sorted by left edge; every left edge >= the previous right edge + 8
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/ui test linestrip`. Expected: the first fails (three names at any width); the rest pass or fail with it.
- [ ] **Step 3:** In the list handed to `placeLabels`, after "Your trip", append the stations with `express` that are not `from`, `to`, `first` or `last`, in line order, through the existing `name()` helper. Nothing else changes: `placeLabels` already drops what has no room.
- [ ] **Step 4:** Run the tests: PASS, with every existing test in the file still green.
- [ ] **Step 5:** Add an instance at `max-width: 1144px` to `preview.html` beside the 620px one, and a sentence to the README: "With more room it names Express stops too, after everything it names today." `pnpm ds:build` green; `pnpm verify` green.
- [ ] **Step 6:** Commit `kit: the line strip names Express stops when it has the room`. Open the PR "LineStrip: Express stops are named when there is room".
