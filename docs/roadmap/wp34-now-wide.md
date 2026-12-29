# WP34 Now's desktop layout: one wide card, and the line at full width

Labels: `screen`, `kit`, `a11y`, `perf`. Branch: `thread/now-wide` from `main`. Agent: any. Issue: #284.

You are one thread rebuilding Now from 960px up. The owner asked on 2026-12-28 for one main card (the saved trip with the next trains inside it), the Plan a trip card gone, and the line at a glance twice as wide; layout A of the canvas was approved on 2026-12-29. Read `CLAUDE.md`, `docs/screens/now.md`, the design [`docs/roadmap/now-systems.md`](now-systems.md) › The page, Caltrain selected, board 1 in [`docs/design/now-systems/`](../design/now-systems/README.md) (its region line and chips are WP35's, not yours), and the plan at the foot of this file: its tasks are your milestones, with the files, signatures and tests.

**Depends on:** nothing unmerged. WP33, WP35 and WP36 run beside you. The strip names only three stations at full width until WP36 merges; that is WP36's to fix, not yours.

## What to build

1. **The board is headed by the hero's train:** "After the 122", or "Next trains · San Francisco southbound" when there is no hero. The board already follows a saved pair and `?at=` (`lib/saved-trip.ts`); the heading follows them too.
2. **SavedTrip (kit, its own commit):** no grey inset; from 520px of its own width the two times share a row with a line between them.
3. **The grid:** the trip and the board are one row on one surface; the line's section spans the row below; row 1 reserves its height so the strip never moves on a normal load.
4. **The Plan a trip card goes,** with its island, its inline script and its tests.
5. **Docs, pictures, `pnpm verify`.**

## You own

- `apps/web/src/pages/index.astro` (but see the shared lines), `apps/web/src/islands/SavedTripIsland.tsx` and its CSS, `apps/web/src/islands/NowDeskIsland.tsx` and its CSS, `apps/web/src/islands/PlanCardIsland.*` (deleted), `apps/web/src/lib/board.ts`, with their tests (`now-desk.test.tsx` among them)
- `packages/ui/src/components/SavedTrip/` and `packages/ui/test/savedtrip.test.tsx` (new)
- `apps/web/e2e/now-wide.spec.ts` (new) and Now's cases in `apps/web/e2e/station-picker.spec.ts`
- `docs/screens/now.md`, SavedTrip's `README.md`, `docs/handoff/now-wide.md`, your row in `docs/roadmap.md`

## Lines you share

- **With WP35:** two lines of `apps/web/src/pages/index.astro` are WP35's, `<SystemStore slot="head" …/>` and `<SystemBar …/>`, both straight under `<Base>` and before the `.now` element. If they are there when you rebase, keep them; the bar is outside your grid.
- **With WP33:** your three action links ("All departures at …", "Open the live map", "See the 122 on the map") carry the class `ct-more`, which WP33 defines; delete the local `.more` rules. If WP33 merged first they are already gone.
- **With WP33:** if `packages/ui/test/style-rules.test.ts` is on `main` when you rebase, take your files off its `NOT_YET` list and make it pass (plan, Task 5, step 2).

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /` green at both sizes in both themes.
- [ ] `e2e/now-wide.spec.ts`: at 1440 the trip and the board share a row and the strip spans both and starts above 900px; the board's heading names the hero's train and never lists it; no Plan a trip card; the strip does not move while the page hydrates and 511 answers; a pair saved in the form reaches the board without a reload; `?at=` puts the board on the hero's clock; at 390 there is no board and no strip.
- [ ] Unit tests pin `boardHeading`, the island's heading after a save and under `?at=`, and SavedTrip's parts, as the plan gives them.
- [ ] Every hero state sits in the left pane: the loading card, the empty form, a late-night notice, a cancelled train, with script off.
- [ ] `e2e/alerts-honesty.spec.ts` is green at 1440 and 390: nothing moves when 511's alerts arrive.
- [ ] Now's first script, before and after, is in the PR, under 45 KB.
- [ ] In your files: no capitals or 800 by hand on a label or a title, no `--ct-link` as a text colour.
- [ ] `docs/screens/now.md` › Desktop describes the one row, the board's two headings and the strip under it, and no longer the Plan card; `docs/handoff/now-wide.md` has the pictures beside board 1 and says that a tip arriving late still pushes the strip.

PR titled "Now: one wide card, and the line at full width". Don't republish the Design System.

## Plan

One commit per task, in order; a step is one action with a result you can check. Paths are given by name, not line: three other threads are editing beside you.

**Goal:** From 960px Now is one wide card (the trip on the left, the next trains on the right) over a line strip the full width of the frame, with no Plan a trip card.

**Architecture:** The two islands stay two islands and nothing nests. The page's grid does the merge: the hero's column and the board are the two cells of one row, a surface drawn behind that row makes them one card, and the line's section spans the row below. The board already follows the hero's trip and moment (`lib/saved-trip.ts`), so its heading can name the hero's train. The kit's SavedTrip loses its inset and learns a wide arrangement by container query, so the same HTML serves a phone and a desktop.

**Tech Stack:** Astro 7, islands written for React and rendered by `preact/compat`, CSS modules, Vitest, Playwright.

**Design:** [`docs/roadmap/now-systems.md`](now-systems.md) › The page, Caltrain selected; refinement 2. Board 1 (`docs/design/now-systems/1-Main.png`, markup in `source/Main.dc.html`) is the look, minus its region line and chips, which are WP35's.

## Global Constraints

- One HTML for every width: nothing in the server's markup depends on the viewport. The hero's start and reverse links work before script, as today.
- Nothing moves when an island hydrates or 511's values arrive (#114): every box that fills later has its height in the HTML.
- Now's first script stays under 45 KB gzip (`pnpm --filter @caltrip/web size`); report before and after.
- The board never repeats the hero's train, shows four rows, and keeps `aria-labelledby="desk-board"` (a test finds it by that).
- The line at a glance stays desktop only; below 960px the page is today's, as board 3.
- In your files the kit's refinements already hold, whether or not WP33 has merged: no capitals or 800 written by hand on a label or a title, no `--ct-link` as a text colour, standalone action links carry the class `ct-more` (WP33 defines it; until it merges they are plain links, which is right).
- Not yours: `packages/ui/src/components/LineStrip/` (WP36), `packages/ui/src/tokens/`, `base.css`, `TabBar` and `apps/web/src/styles/app.css` (WP33), anything under `apps/web/src/pages/systems/` or named `System*` (WP35).
- Don't republish the Design System.

## Review Focus

- **A tip that arrives late.** The strip is now under the card, so a TipCard appearing after 511 answers makes the card taller and pushes the strip. Accepted: today it pushes the lines under the hero the same way. Task 3's shift test covers the normal load only; say so in the handoff.
- **A pair saved in the empty form, and `/?at=…`.** The board follows both on `main`; the new heading must too, or it names a train the hero doesn't show. Task 1's two island tests.
- **No hero train** (no saved trip, service over, `/?trip=none`). The heading falls back to "Next trains · San Francisco southbound" and the left pane holds the form or the notice. Task 1's and Task 3's tests.
- **Long names at 960px.** "South San Francisco → San Jose Diridon" in a 420px pane: the title wraps, the two times fall back to the stacked arrangement, nothing overflows. Task 3's test at 390 pins the stacked arrangement, and Task 2's 400px preview shows the wrap; look at it.

---

### Task 1: The board is headed by the hero's train

`main` already has one reader of the saved trip for both islands (`apps/web/src/lib/saved-trip.ts`: `saveTrip`, `onTripSaved`, `momentAsked`), and `NowDeskIsland` already works out the hero (`heroAt`) to leave its train off the board. Only the heading is missing.

**Files:**
- Modify: `apps/web/src/lib/board.ts`, `apps/web/src/lib/board.test.ts`, `apps/web/src/islands/NowDeskIsland.tsx` (the `h2#desk-board`), `apps/web/src/islands/now-desk.test.tsx`

**Interfaces:**
- Produces: `boardHeading(hero: { train: string | number } | null, origin: string, direction: "sb" | "nb"): { title: string; sub: string | null }`.

- [ ] **Step 1: Write the failing tests.**

```ts
// board.test.ts
it("names the hero's train, or the origin and direction without one", () => {
  expect(boardHeading({ train: 122 }, "San Francisco", "sb")).toEqual({ title: "After the 122", sub: "San Francisco, southbound" });
  expect(boardHeading(null, "San Francisco", "sb")).toEqual({ title: "Next trains · San Francisco southbound", sub: null });
  expect(boardHeading(null, "Palo Alto", "nb").title).toBe("Next trains · Palo Alto northbound");
});
// now-desk.test.tsx, beside "a trip saved from another station moves the board to that station" and "with ?at, lists the trains after that moment's hero"
it("is headed by the hero's train, and by the origin when there is no hero", async () => {
  // with ?trip=none: heading "Next trains · San Francisco southbound"; after saveTrip(pair): heading "After the <that hero's train>"
});
it("with ?at, is headed by that moment's hero", async () => { /* the heading's number is the train the existing ?at test leaves off the board */ });
```

- [ ] **Step 2:** `pnpm --filter @caltrip/web test board now-desk`. Expected: FAIL, `boardHeading` doesn't exist.
- [ ] **Step 3:** Write `boardHeading`; in `NowDeskIsland` return the hero from the memo that already computes it and render `title` in the `h2` and `sub` beside it in `ct-text-small`, `ink-3`. The `h2` keeps `id="desk-board"`.
- [ ] **Step 4:** Run the tests: PASS, with the six tests already in `now-desk.test.tsx` green.
- [ ] **Step 5:** Commit `now: the board is headed by the hero's train`.

### Task 2: SavedTrip without its inset, and wide

**Files:**
- Modify: `packages/ui/src/components/SavedTrip/SavedTrip.tsx` (the `.inset` block), `SavedTrip.module.css` (`.root`, `.title`, `.inset`, `.leg`, `.stopRow`, `.footer`, `.alsoTitle`), `README.md`, `preview.html`
- Create: `packages/ui/test/savedtrip.test.tsx`

**Interfaces:**
- Produces: no new prop. `.root` is a size container (`container-type: inline-size`); the parts carry `data-part="train" | "from" | "to" | "stops" | "leaves"` for tests and the page.

- [ ] **Step 1: Write the failing test** (render with `renderToString` and parse, as `packages/ui/test/linestrip.test.tsx` does; props from `SavedTrip/preview.html`'s evening trip):

```tsx
it("has no inset: the train, the two stops, the disclosure and the footer are the card's own children", () => {
  const root = html(<SavedTrip {...evening} />).querySelector("section")!;
  for (const part of ["train", "from", "to", "stops", "leaves"]) expect(root.querySelector(`:scope > [data-part="${part}"]`)).not.toBeNull();
});
it("heads Also leaving with the label style, not capitals of its own", () => {
  expect(html(<SavedTrip {...evening} />).querySelector("h2")!.className).toContain("ct-text-label");
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/ui test savedtrip`: FAIL.
- [ ] **Step 3:** In `SavedTrip.tsx` remove the `.inset` wrapper and the `.leg` wrapper: `.trainLine`, the departure's `.stopRow`, the StopsDisclosure, the arrival's `.stopRow` and `.footer` become children of `.root`, in that order, with the `data-part`s. The actions (with the RemindButton and its note), the notice and everything else stay as they are. In the CSS: delete `.inset` and `.leg`; `.title` is 650 at -0.02em; `.alsoTitle` drops its capitals for the `ct-text-label` class; `.root` gains `container-type: inline-size`.
- [ ] **Step 4:** Add the wide arrangement under `@container (min-width: 520px)` (*start*): `from` and `to` share one row, each with its time over its station's name, `to` right-aligned, with a 2px `ink` line between them ending in a hollow dot at `from` and a solid one at `to`; `stops` and `leaves` share the next row, `leaves` at the right, over the footer's hairline. Below 520px it is today's stack, without the grey ground.
- [ ] **Step 5:** Run the test: PASS. Add a 640px-wide and a 400px-wide instance to `preview.html`; update the README's first paragraph (no inset; the wide arrangement and its width). `pnpm ds:build` green.
- [ ] **Step 6:** Commit `kit: SavedTrip loses its inset and sets its two times on one row when it has the room`.

### Task 3: One card, and the strip under it

**Files:**
- Modify: `apps/web/src/pages/index.astro` (the markup inside `.now`, and the style block), `apps/web/src/islands/SavedTripIsland.tsx` and `SavedTripIsland.module.css`, `apps/web/src/islands/NowDeskIsland.tsx` and `NowDeskIsland.module.css`
- Create: `apps/web/e2e/now-wide.spec.ts`

- [ ] **Step 1: Write the failing spec** `now-wide.spec.ts` (tag the first two `@core`; set the clock and storage as `e2e/station-picker.spec.ts` › "at 1440 no train is in both the hero and the board" does):

```ts
const hero = (p: Page) => p.locator(".trip"), board = (p: Page) => p.locator('[aria-labelledby="desk-board"]'), line = (p: Page) => p.locator('[aria-labelledby="desk-line"]');
test("at 1440 the trip and the next trains are one row, and the strip spans both", async ({ page }) => {
  // goto "/", wait for the board's four rows
  const [h, b, l] = await Promise.all([hero(page), board(page), line(page)].map((x) => x.boundingBox()));
  expect(Math.abs(h!.y - b!.y)).toBeLessThanOrEqual(1);
  expect(b!.x).toBeGreaterThan(h!.x + h!.width - 1);
  expect(Math.abs(l!.x - h!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(l!.x + l!.width - (b!.x + b!.width))).toBeLessThanOrEqual(1);
  expect(l!.y).toBeGreaterThan(Math.max(h!.y + h!.height, b!.y + b!.height));
  expect(l!.y).toBeLessThan(900);
});
test("the board is headed by the hero's train and never lists it", async ({ page }) => {
  // hero's "Train N" → board's h2 is `After the N`; no row's chip is N; four rows
});
test("there is no Plan a trip card", async ({ page }) => { await expect(page.getByRole("heading", { name: "Plan a trip" })).toHaveCount(0); });
test("the strip does not move while the page hydrates and 511 answers", async ({ page }) => {
  // a layout-shift observer from first paint, as e2e/alerts-honesty.spec.ts does for #135; sum of shifts whose sources include the line's section is 0
});
test("a pair saved in the empty form reaches the board without a reload", async ({ page }) => {
  // goto "/?trip=none" at 1440; heading "Next trains · San Francisco southbound"; save Millbrae → Tamien in the form; heading becomes "After the N" and the sub "Millbrae, southbound"
});
test("with ?at= the board is on the hero's clock", async ({ page }) => { /* goto "/?at=2026-12-28T10:00:00-08:00": hero Train 122, heading "After the 122", first row 124 */ });
test("at 390 there is no board and no strip", async ({ page }) => { /* both hidden; the hero's two times are stacked: to.y > from.y + from.height - 1 */ });
test("at 1440 the hero's two times share a row", async ({ page }) => { /* |from.y - to.y| <= 2 */ });
```

- [ ] **Step 2:** `pnpm build:e2e && pnpm e2e now-wide`. Expected: FAIL (two columns, a Plan card, the old heading).
- [ ] **Step 3:** The grid, in `index.astro`'s style block from 960px: `.now` is two columns, `minmax(0, 1.25fr) minmax(0, 1fr)`, with no column gap and `--ct-space-5` between rows. `.trip` is row 1, column 1. `.side`, and the `.desk` wrapper inside it, are `display: contents`, so the island's sections are the grid's own items: the board row 1, column 2; the line's section row 2, both columns; the page's source line and no-script notes row 3, both columns. `.now::before` fills row 1 across both columns with `surface`, `radius-card` and `shadow-card`; the two panes sit on it with `--ct-space-6` of padding and no ground, radius or shadow of their own, the board with a 1px `hairline` at its left, stretched to the row's height. Row 1 reserves the usual hero's height (`min-height`, measured on the built page with the status strip in; *start* 456px).
- [ ] **Step 4:** The panes. `SavedTripIsland` passes SavedTrip a class that, from 960px, removes its ground, radius, shadow and padding (the doubled-class way `.alsoNarrow.alsoNarrow` already wins over the kit's rule), and its loading card and empty form do the same, so every state sits in the left pane. `NowDeskIsland`'s board section drops `card` for a pane class; its foot keeps "All departures at …" (with `ct-more`) and its sources mark (`PageSources`) on one row at the pane's bottom. The hero's own "See the 122 on the map" (`.onMap`) takes `ct-more` too, and loses its hand-written weight. Its line section keeps `card`, moves "Open the live map" (with `ct-more`) into the heading row at the right, before the InfoTip, and passes the strip `width={1144}`.
- [ ] **Step 5:** The same three edits to the scenario's static markup in `index.astro` (its board, headed "Live board · …" today, takes `boardHeading`'s words; its strip's `width={560}` becomes `1144`) and to the no-script branch: the whole-day card is the left pane, and the no-script line card spans row 2.
- [ ] **Step 6:** `pnpm build:e2e && pnpm e2e now-wide`: all but the Plan card test PASS. `pnpm e2e alerts-honesty` green at 1440 and 390.
- [ ] **Step 7:** Commit `now: one wide card over the line at full width`.

### Task 4: The Plan a trip card goes

**Files:**
- Delete: `apps/web/src/islands/PlanCardIsland.tsx`, `apps/web/src/islands/PlanCardIsland.module.css`
- Modify: `apps/web/src/pages/index.astro` (the `desk-plan` section and its two imports), `apps/web/src/islands/StationFields.tsx` (a comment that names the card), `apps/web/e2e/station-picker.spec.ts`

- [ ] **Step 1:** Remove the section, its inline script and the two imports. Keep `StationFields`: `components/StationBar.tsx` and `SavedTripIsland.tsx` use it.
- [ ] **Step 2:** In `station-picker.spec.ts` › "station picker on Now" delete the card's tests: "the card's From opens the picker, and Show trains lands on Plan with the pair"; the two that begin "a press on the card's From before …"; "a press on From that the rider has tabbed away from isn't replayed"; the two that begin "a swap before the card's fields are live …"; "the card's swap button swaps the two"; "with the keyboard alone the card's pickers open, filter, choose and close, focus back on the field"; and, under "Now without script", "the Plan a trip card is native selects and still GETs /plan". Delete the helper `cardWithFieldsHeld`. Drop the `card` entry from the axe loop and from the "hydrates without a layout shift" loop. Move "a press on the open field or its label closes the picker, and so does one outside" to run on `/plan/`'s From field: it tests the picker, not the card.
- [ ] **Step 3:** `pnpm build:e2e && pnpm e2e now-wide station-picker` green. `pnpm --filter @caltrip/web size`: note Now's first script against `main`'s.
- [ ] **Step 4:** Commit `now: the Plan a trip card goes; the Plan tab is the way in`.

### Task 5: Docs, pictures, the whole check

**Files:**
- Modify: `docs/screens/now.md` (Now, Desktop), SavedTrip's `README.md`, `docs/roadmap.md` (take WP34's row out of Open packages)
- Create: `docs/handoff/now-wide.md` from `docs/handoff/TEMPLATE.md`, pictures in `docs/handoff/now-wide/`

- [ ] **Step 1:** In `docs/screens/now.md`, rewrite Desktop for the one row and the strip under it, the board's two headings and no Plan card; say under Now that the hero has no inset and when its times share a row.
- [ ] **Step 2:** If `packages/ui/test/style-rules.test.ts` is on `main` when you rebase, take SavedTrip, the two islands and `pages/index.astro` out of its `NOT_YET` list and make it pass.
- [ ] **Step 3:** `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes / --out docs/handoff/now-wide`. The handoff holds the pictures beside board 1, the script figures, and the tip's accepted push.
- [ ] **Step 4:** Commit `docs: Now's desktop layout`. Open the PR "Now: one wide card, and the line at full width".
