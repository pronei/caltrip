# WP35 Systems on Now: the region, a picker for six systems, and a page for each

Labels: `screen`, `kit`, `a11y`. Branch: `thread/now-systems` from `main`. Agent: any. Issue: #285.

You are one thread making Caltrip's first page the Bay Area's. The owner asked on 2026-12-28 for Now to say which region it covers (Los Angeles and San Diego come next) and to let a rider choose a transit system; on 2026-12-29 they chose the kit's vehicle glyphs as each system's mark and approved the design. Almost everything you build is a new file. Read `CLAUDE.md`, the design [`docs/roadmap/now-systems.md`](now-systems.md) › The page, Caltrain selected (region line, chips, the phone's button and sheet), What another system shows, and How the choice is kept; boards 1, 3, 4 and 6 in [`docs/design/now-systems/`](../design/now-systems/README.md) with the design's corrections to them; `docs/map/systems.md` and `docs/map/trains.md` for the words you reuse; and the plan at the foot of this file: its tasks are your milestones, with the files, signatures and tests.

**Depends on:** nothing unmerged. WP33, WP34 and WP36 run beside you.

**Know before you start:** the repo holds published stop times only for ferries and regional rail. A system's page is an overview and says so; it has no departures, fares or saved trips. Don't build a departure board.

## What to build

1. **`lib/system.ts`:** a system's address and its facts in words.
2. **SystemPicker (kit, its own commit):** six links as chips or rows, the current one marked, each with its vehicle on a tile.
3. **The stored choice:** an inline head script that keeps the last system on the device and, on `/` with nothing after the path, goes to it before first paint.
4. **The bar:** the region line and the chips from 960px; one button and the kit's Sheet on a phone; the links in the HTML without script.
5. **`/systems/<id>/`** for BART, VTA, Muni, ferries and regional rail: facts, lines, one live line in the map's words, two links, one honest sentence.
6. **Now gets the bar,** and the two links that speak of a Caltrain trip say `?system=caltrain`.
7. **Docs, pictures, `pnpm verify`.**

## You own

- `apps/web/src/lib/system.ts`, `apps/web/src/components/SystemStore.astro` and `SystemBar.astro`, `apps/web/src/islands/SystemSheetIsland.*` and `SystemLiveIsland.*`, `apps/web/src/pages/systems/`, `apps/web/e2e/systems.spec.ts` (all new)
- `packages/ui/src/components/SystemPicker/` (new), its line in `packages/ui/src/index.ts`, `packages/ui/test/systempicker.test.tsx`
- one link each in `apps/web/src/pages/ride/[train].astro` and `apps/web/src/pages/404.astro`; one entry in `apps/web/scripts/qa-browser.mjs`
- `docs/screens/systems.md` (new) and its mention in `docs/screens.md`, one sentence in `docs/screens/now.md`, `docs/handoff/now-systems.md`, your row in `docs/roadmap.md`

## Lines you share

- **With WP34:** `apps/web/src/pages/index.astro` is WP34's. You add two lines to it and nothing else: `<SystemStore slot="head" system="caltrain" />` and `<SystemBar system="caltrain" />`, both straight under `<Base>` and before the `.now` element. The bar brings its own `.frame` and sits outside Now's grid, so it is right before and after WP34 rebuilds that grid. Whoever merges second rebases.
- **With WP33:** your standalone links carry `ct-more`, which WP33 defines; until it merges they are plain links. Your new CSS is written to the refined look from the start.

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /,/systems/bart/,/systems/ferry/` green at both sizes in both themes.
- [ ] `e2e/systems.spec.ts`: with BART stored `/` goes to BART; a stored value that isn't a system, storage that throws, `/?trip=none` and `/?at=…` all stay on `/`; `/?system=caltrain` stores Caltrain; a system's page stores itself; the six links are in order with the page's own marked; at 390 the button opens the sheet and Escape gives focus back; with script off at 390 the six links are on the page; the live line reads the map's words with no "On ·", and nothing moves when it arrives; Ride's "← Now" lands on Caltrain's Now.
- [ ] Unit tests pin `systemHref`, `systemFacts`, `isSystem` and SystemPicker as the plan gives them.
- [ ] Every figure on a system's page is from `network.json` or the live view; `pnpm check`'s `honest.mjs` and `once.mjs` pass on the five pages (no `fullFooter` there).
- [ ] `network.json` is in no script: `pnpm --filter @caltrip/web size` shows each `/systems/<id>/` under 45 KB.
- [ ] With the keyboard alone: the chips, the phone's button, the sheet's rows and its close all work, focus visible throughout.
- [ ] `docs/screens/systems.md` says what was built; `docs/handoff/now-systems.md` has the pictures beside boards 1, 3 and 4, and says an unvisited system page offline falls back to the timetable.

PR titled "Now: the Bay Area's six systems, and a page for each". Say in it that the owner may add `/systems/bart/` to `lighthouserc.cjs` after merging. Don't republish the Design System.

## Plan

One commit per task, in order; a step is one action with a result you can check. Paths are given by name, not line: three other threads are editing beside you.

**Goal:** Now says it is the Bay Area's, lets a rider choose one of six systems, remembers the choice, and gives each of the other five systems a page of its own.

**Architecture:** HTML first and no client router. `/` stays Caltrain's page; each other system is a static page at `/systems/<id>/`, and the picker is six plain links, so everything works without script. A new kit component, SystemPicker, draws the links as chips (desktop) or rows (the phone's sheet). One inline script in the head keeps the last system chosen in `localStorage` and, on `/` alone, sends a returning rider to it before first paint. Almost every file is new; Now's page gains two lines.

**Tech Stack:** Astro 7 (`getStaticPaths`), islands written for React and rendered by `preact/compat`, the kit (`packages/ui`, React 18 and 19), Vitest, Playwright.

**Design:** [`docs/roadmap/now-systems.md`](now-systems.md) › The page, Caltrain selected (region line, chips, the phone's button and sheet); What another system shows; How the choice is kept. Boards 1, 3, 4 and 6 (`docs/design/now-systems/`), with the design's corrections to them: the repo's system order, a full-height sheet with no scrim, the region as text and not a heading.

## Global Constraints

- The six systems in `SYSTEMS`' order (`@caltrip/data/network`): Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail, named by `SYSTEM_NAME`.
- A system's mark is its vehicle glyph (`KIND_ICON`) on a tile in its colour. Never an agency's logo or wordmark.
- Region copy, exactly: "Bay Area" and "Los Angeles and San Diego come next."
- Every figure on a system's page comes from `network.json` at build time or the live service's `network` view, in the map's own words. No time, count or position is made up.
- `network.json` never enters a script: only Astro frontmatter may read it (`apps/web/src/baymap/server.ts`).
- A system page's first script stays under 45 KB gzip, and nothing on it moves when the live line arrives.
- The pages work without script: the six links are in the HTML at every width.
- New CSS is written to the refined look whether or not WP33 has merged: `ct-text-*` classes for type, no capitals or 800 by hand, no `--ct-link` as a text colour, standalone action links carry `ct-more`.
- A system page does not set `fullFooter` (`scripts/once.mjs` allows the heritage line on `/` only).
- Not yours: Now's page beyond Task 6's two lines, SavedTrip, the two Now islands (WP34); tokens, `base.css`, TabBar (WP33); LineStrip (WP36). Don't republish the Design System.

## Review Focus

- **A stored value that isn't a system** (`"caltrain "`, `"sfmta"`, `"{}"`), or storage that throws (private mode): `/` stays `/`. Task 3's tests.
- **`/?trip=none` and `/?at=…` with BART stored:** stay on `/`, since the address carries something. Task 3's tests.
- **A rider who chose BART, then follows a Caltrain link** (Ride's "← Now", the 404's line): lands on Caltrain's Now, and Caltrain is stored again. Task 6's test.
- **No live service, or one that hasn't answered:** the live line says so in the map's words and holds its height. Task 5's tests.
- **Offline, a system page never visited:** the service worker answers with `/timetable/`. Nothing to build; say so in the handoff.

---

### Task 1: Names, order and addresses

**Files:**
- Create: `apps/web/src/lib/system.ts`, `apps/web/src/lib/system.test.ts`

**Interfaces:**
- Produces:
  - `SYSTEM_KEY = "caltrip.system"`; `REGION = { name: "Bay Area", next: "Los Angeles and San Diego come next." }`.
  - `systemHref(id: SystemId, on: SystemId): string`: the address of `id`'s page for a link drawn on `on`'s page.
  - `systemFacts(id: SystemId, n: { lines: number; stations: number }): string`.
  - `isSystem(v: unknown): v is SystemId`.

- [ ] **Step 1: Write the failing test.**

```ts
it("Caltrain's page is the root; from another system's page the link says so", () => {
  expect(systemHref("caltrain", "caltrain")).toBe("/");
  expect(systemHref("caltrain", "bart")).toBe("/?system=caltrain");
  expect(systemHref("bart", "caltrain")).toBe("/systems/bart/");
  expect(systemHref("ferry", "bart")).toBe("/systems/ferry/");
});
it("words each system's facts in its own nouns", () => {
  expect(systemFacts("bart", { lines: 6, stations: 50 })).toBe("6 lines · 50 stations");
  expect(systemFacts("muni", { lines: 6, stations: 124 })).toBe("6 lines · 124 stops");
  expect(systemFacts("ferry", { lines: 12, stations: 15 })).toBe("12 routes · 15 terminals");
  expect(systemFacts("rail", { lines: 2, stations: 19 })).toBe("2 lines · 19 stations");
  expect(systemFacts("caltrain", { lines: 1, stations: 30 })).toBe("30 stations · saved trips, fares, live times");
});
it("knows a system from anything else", () => {
  expect(["bart", "caltrain"].every(isSystem)).toBe(true);
  expect(["sfmta", "caltrain ", "", null, {}].some(isSystem)).toBe(false);
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/web test system`: FAIL.
- [ ] **Step 3:** Write the module (types and `SYSTEMS` from `@caltrip/data/network`; no JSON import). Run: PASS.
- [ ] **Step 4:** Commit `now: a system's address and its facts in words`.

### Task 2: SystemPicker, in the kit

**Files:**
- Create: `packages/ui/src/components/SystemPicker/SystemPicker.tsx`, `SystemPicker.module.css`, `README.md`, `preview.html` (line 1 `<!-- @dsCard group="Navigation" height=520 -->`), `packages/ui/test/systempicker.test.tsx`
- Modify: `packages/ui/src/index.ts` (one export line)

**Interfaces:**
- Produces:

```ts
export type SystemPickerItem = { system: SystemKey; name: string; href: string; note?: string };
export type SystemPickerProps = { items: SystemPickerItem[]; current: SystemKey; variant?: "chips" | "rows"; label?: string; className?: string };
export function SystemPicker(props: SystemPickerProps): JSX.Element;
```

- [ ] **Step 1: Write the failing test** (render with `renderToString` and parse, as `packages/ui/test/linestrip.test.tsx` does):

```tsx
const items = [{ system: "caltrain", name: "Caltrain", href: "/", note: "30 stations" }, { system: "bart", name: "BART", href: "/systems/bart/", note: "6 lines · 50 stations" }] as const;
it("is a named nav of links, in the order given, with the current one marked", () => {
  const nav = html(<SystemPicker items={[...items]} current="bart" />).querySelector("nav")!;
  expect(nav.getAttribute("aria-label")).toBe("Transit system");
  expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/", "/systems/bart/"]);
  expect([...nav.querySelectorAll('[aria-current="page"]')].map((a) => a.textContent)).toEqual([expect.stringContaining("BART")]);
  expect(nav.querySelector("button")).toBeNull();
});
it("chips are the name alone; rows add the note, and Showing on the current one", () => {
  expect(html(<SystemPicker items={[...items]} current="bart" />).textContent).not.toContain("50 stations");
  const rows = html(<SystemPicker items={[...items]} current="bart" variant="rows" />);
  expect(rows.textContent).toContain("6 lines · 50 stations");
  expect(rows.querySelector('[aria-current="page"]')!.textContent).toContain("Showing");
});
it("draws each system's vehicle, hidden from a screen reader", () => {
  expect(html(<SystemPicker items={[...items]} current="bart" />).querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/ui test systempicker`: FAIL.
- [ ] **Step 3:** Build it. A `<nav aria-label>` holding a `<ul>` of `<a href>`. The tile is SystemCard's (`SystemCard.module.css`: the system's colour through a per-system class, the glyph in `surface`): 28px with a 17px glyph in `chips`, 32px with a 20px glyph in `rows`. `chips`: a 44px pill on `surface` with a 1px `border` edge; the current one has a 2px `ink` edge, weight 800 and a 16px check after its name. `rows`: at least 60px tall, the name over its note, a chevron at the right, and on the current one a `surface-2` ground with a check and the word "Showing" in place of the chevron. Hover is Roll on the ground; no other motion.
- [ ] **Step 4:** Run the test: PASS. Write the README (first sentence: "The six transit systems as links, one of them the page's own: a row of chips on desktop, a list of rows in the phone's sheet.") and the preview (both variants, each system current once, and a dark instance). Export it. `pnpm ds:build` green.
- [ ] **Step 5:** Commit `kit: SystemPicker`.

### Task 3: The stored choice

**Files:**
- Create: `apps/web/src/components/SystemStore.astro`, `apps/web/e2e/systems.spec.ts`

**Interfaces:**
- Produces: `<SystemStore slot="head" system={id} />`, an inline script for `Base.astro`'s `head` slot, written the way `apps/web/src/baymap/BayMapPage.astro` writes its own (`is:inline`, `define:vars`, one `try`).

- [ ] **Step 1: Write the failing spec** (storage set with `page.addInitScript`, as `e2e/map-stops.spec.ts`). The cases that need a system page wait for Task 5; write them all now and mark those `test.fixme` until then.

```ts
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("caltrip.system"));
test("with BART stored, / goes to BART's page", async ({ page }) => { /* store "bart"; goto "/"; URL ends /systems/bart/ */ });
for (const bad of ["sfmta", "caltrain ", "{}"]) test(`a stored ${JSON.stringify(bad)} is not a system: / stays`, async ({ page }) => { /* URL path is "/" */ });
for (const q of ["?trip=none", "?at=2026-12-28T10:00:00-08:00"]) test(`with BART stored, /${q} stays`, async ({ page }) => { /* path "/", search unchanged */ });
test("/?system=caltrain stores Caltrain and stays", async ({ page }) => { /* store "bart"; goto; path "/"; stored() === "caltrain"; then goto "/" stays */ });
test("a system's page stores it", async ({ page }) => { /* goto /systems/vta/; stored() === "vta" */ });
test("storage that throws leaves / alone", async ({ page }) => { /* addInitScript that makes localStorage.getItem throw; goto "/"; path "/"; no page error */ });
```

- [ ] **Step 2:** `pnpm build:e2e && pnpm e2e systems`: FAIL.
- [ ] **Step 3:** Write `SystemStore.astro`. With `system` another system's: it stores that id. With `system="caltrain"`: if the address has `system=caltrain` it stores `caltrain`; otherwise, only when `location.search` is empty and the stored value is one of the five other ids (the list passed in by `define:vars`, never a pattern), it calls `location.replace("/systems/" + id + "/")`. Everything inside one `try`.
- [ ] **Step 4:** Leave the spec failing on the cases that need Tasks 5 and 6. Commit `now: the last system chosen is kept on the device`.

### Task 4: The region line, the chips and the phone's sheet

**Files:**
- Create: `apps/web/src/components/SystemBar.astro`, `apps/web/src/islands/SystemSheetIsland.tsx`, `apps/web/src/islands/SystemSheetIsland.module.css`

**Interfaces:**
- Consumes: `SystemPicker`, `systemHref`, `systemFacts`, `REGION`; `pageNetwork()` and `systemLines()` from `apps/web/src/baymap/server.ts` (frontmatter only).
- Produces: `<SystemBar system={id} />`, which wraps itself in the page's `.frame` (`apps/web/src/styles/app.css`) with `--ct-space-3` under it, and inside it `SystemSheetIsland({ items: SystemPickerItem[]; current: SystemKey; region: { name: string; next: string } })`.

- [ ] **Step 1:** Add to `systems.spec.ts`, failing:

```ts
test("at 1440 the bar says the region and offers six systems, in order", async ({ page }) => {
  // on /systems/bart/: text "Bay Area" and "Los Angeles and San Diego come next."; nav "Transit system" link names
  // ["Caltrain","BART","VTA light rail","Muni Metro","Ferries","Regional rail"]; BART aria-current="page"; no second h1
});
test("at 390 one button opens the sheet, and Escape gives focus back", async ({ page }) => {
  // button named "Caltrain, Bay Area · 1 of 6 systems, choose a transit system" has aria-expanded="false"; press → dialog "Transit system"
  // with six links and "Coming next"; Escape → dialog gone, focus on the button
});
test.describe("without script", () => { test.use({ javaScriptEnabled: false });
  test("at 390 the six links are on the page", async ({ page }) => { /* nav "Transit system" visible with six links */ }); });
```

- [ ] **Step 2:** Build `SystemBar.astro`. In frontmatter work out the six items (name, `systemHref(id, system)`, `systemFacts` from the network's counts). It renders, in order: the region line (the `pin` icon, "Bay Area" in `ct-text-title` as a `<p>`, the `next` sentence in `ct-text-small` `ink-3`), shown from 960px; `<SystemPicker variant="chips">` as static HTML, shown from 960px, and below 960px only when script is off (`ct-nojs-only`, `apps/web/src/styles/app.css`); and `<SystemSheetIsland client:media="(max-width: 959px)">` in a `ct-js-only` wrapper shown below 960px.
- [ ] **Step 3:** Build the island. Closed: one full-width button, 52px, `aria-haspopup="dialog"`, `aria-expanded`, the current system's 32px tile, its name over "Bay Area · 1 of 6 systems", a chevron; its accessible name ends ", choose a transit system". Open: the kit's Sheet as `StationPickerOpen.tsx` opens it (`open`, `onClose`, `height="full"`, `title="Transit system"`, `subtitle="Bay Area"`), holding `<SystemPicker variant="rows">` and under a hairline "Coming next" (`ct-text-label`) with "Los Angeles and San Diego. Caltrip covers the Bay Area for now."
- [ ] **Step 4:** `pnpm e2e systems`: these three pass once Task 5's page exists; until then check them against `/` by adding Task 6's two lines locally. Commit `now: the region, the system chips and the phone's sheet`.

### Task 5: A page for each other system

**Files:**
- Create: `apps/web/src/pages/systems/[id].astro`, `apps/web/src/islands/SystemLiveIsland.tsx`, `apps/web/src/islands/SystemLiveIsland.module.css`
- Modify: `apps/web/scripts/qa-browser.mjs` (add `"/systems/bart/"` to `ROUTES`)

**Interfaces:**
- Consumes: `cardNote` (`apps/web/src/baymap/cardWords.ts`), `useLive`, `useNow`, `heardFrom`, `tooOld` (`apps/web/src/lib/live.ts`), `NetworkView` (`@caltrip/data/live/browser`), `SCENARIO` (`apps/web/src/lib/mode.ts`).
- Produces: `SystemLiveIsland({ system: SystemId })`, one line of text.

- [ ] **Step 1:** Take the `fixme` off Task 3's cases and add, failing (live views through `routeLive(page, { network: view })`, `apps/web/e2e/live.ts`):

```ts
test("BART's page says what it is and what Caltrip doesn't have", async ({ page }) => {
  // h1 "BART"; "6 lines · 50 stations"; list named "BART lines" with six items; links "The live map" → /map/ and
  // "Every line, stop by stop" → /map/lines/; the sentence "Caltrip has no departure times, fares or saved trips for BART yet.
  // Plan, Timetable and Stations cover Caltrain."; the Now tab is current
});
test("the live line is the map's words, without its switch", async ({ page }) => {
  // with a network view whose bart status has 38 vehicles from stop times: text "38 trains · estimated from BART's stop times"; no "On ·"
});
test("with no live service the line says so, and nothing moves when it does", async ({ page }) => {
  // text "No live data right now"; a layout-shift observer from first paint sums to 0
});
for (const id of ["bart", "vta", "muni", "ferry", "rail"]) test(`${id} has a page with one h1`, async ({ page }) => { /* 200; exactly one h1 */ });
```

- [ ] **Step 2:** Write the page. `getStaticPaths` returns the five ids, as `pages/stations/[id].astro` returns its stations. `<Base title={`Caltrip · ${name}`} tab="now">` with `<SystemStore slot="head" system={id} />`; then `<SystemBar system={id} />`; then, in a `.frame`, one card: the 32px tile and the name as the `h1`; `systemFacts`; the live line; the lines as a `<ul aria-label="BART lines">`, each a 14px swatch in the line's colour from `systemLines()` beside its name; the two links with `ct-more`; and the honest sentence in `ct-text-small` `ink-2`, with the system's name in it.
- [ ] **Step 3:** Write the island. `useLive<NetworkView>(SCENARIO ? null : "network")`; drop a cached or too-old view as `BayMap.tsx` does; take the system's row from `view.systems`; print `cardNote(system, { on: true, missing: false, status, now, heard }).replace(/^On · /, "")`, leaving `lines` out so the count of lines is said once, by the facts. The server's HTML is the same element holding `GETTING_LIVE` at a fixed 18px line, so the answer changes words and no height. `client:load`.
- [ ] **Step 4:** `pnpm build:e2e && pnpm e2e systems` green. `pnpm --filter @caltrip/web size`: `/systems/<id>/` under 45 KB; if `cardWords.ts` pulls in map code, import only what the line needs.
- [ ] **Step 5:** Commit `now: a page for each of the other five systems`.

### Task 6: Now gets the bar, and the links to it

**Files:**
- Modify: `apps/web/src/pages/index.astro` (two lines, shared with WP34), `apps/web/src/pages/ride/[train].astro`, `apps/web/src/pages/404.astro`

- [ ] **Step 1:** Add to `systems.spec.ts`, failing:

```ts
test("from BART's page the Caltrain chip goes home and is remembered", async ({ page }) => { /* click → "/?system=caltrain"; hero or its form shows; stored() === "caltrain" */ });
test("with BART stored, Ride's way back lands on Caltrain's Now", async ({ page }) => { /* goto /ride/526/; follow "← Now"; path "/"; stored() === "caltrain" */ });
test("Now carries the bar with Caltrain current", async ({ page }) => { /* on "/": nav "Transit system", Caltrain aria-current */ });
```

- [ ] **Step 2:** In `index.astro`: `<SystemStore slot="head" system="caltrain" />` as `<Base>`'s first child, and `<SystemBar system="caltrain" />` as the next, before the `.frame.stack.now` element and outside it. The bar brings its own `.frame`, so it is no part of Now's grid and is right whether or not WP34 has rebuilt that grid. Nothing else in that file.
- [ ] **Step 3:** `ride/[train].astro` "← Now" and `404.astro` "Now" point at `/?system=caltrain`. The header's brand link, the Now tab and the map's home arrow stay `/`: they follow the stored system.
- [ ] **Step 4:** `pnpm e2e systems now-wide station-picker alerts-honesty` green (`now-wide` only if WP34 has merged): the bar must not have broken a layout-shift test on `/`.
- [ ] **Step 5:** Commit `now: the bar on Now, and Caltrain's links say Caltrain`.

### Task 7: Docs, pictures, the whole check

**Files:**
- Create: `docs/screens/systems.md`; `docs/handoff/now-systems.md` from `docs/handoff/TEMPLATE.md`, pictures in `docs/handoff/now-systems/`
- Modify: `docs/screens.md` (name the new file and the route), `docs/screens/now.md` (one sentence for the bar), `docs/roadmap.md` (take WP35's row out of Open packages)

- [ ] **Step 1:** Write `docs/screens/systems.md`: the addresses, the stored choice and its three rules, what a system's page holds and what it says it lacks, the phone's sheet, without script.
- [ ] **Step 2:** `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /,/systems/bart/,/systems/ferry/ --out docs/handoff/now-systems`. The handoff holds the pictures beside boards 1, 3 and 4, the script figures, and the offline note.
- [ ] **Step 3:** `lighthouserc.cjs` has its own list of pages and always runs `main`'s copy. Leave it; say in the PR that the owner may add `/systems/bart/` after merging.
- [ ] **Step 4:** Commit `docs: systems on Now`. Open the PR "Now: the Bay Area's six systems, and a page for each".
