# WP37 Stations: every system's stations, by line

Labels: `screen`, `kit`, `a11y`. Branch: `thread/stations-list` from `main`. Agent: any. Issue: #293.

You are one thread turning Stations from Caltrain's 31 stations by fare zone into every station of the six systems, listed by line. Each row carries its system's mark. A chip for each system narrows the list, a system with several lines opens a card of line switches, and typing in the search bar narrows the list with a new motion, Shunt. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design `docs/roadmap/stations.md` (gone since WP38: `git show 29042a2:docs/roadmap/stations.md`) › The list, Systems and the line card, Search, Motion and What the boards can't show; boards 1 to 4, 9, 10 and 12 in [`docs/design/stations/`](../design/stations/README.md) and the prototype `source/Main.dc.html` for exact copy; `docs/screens/stations.md` › The index for what stays; `docs/data/network.md`; and the plan at the foot of this file: its tasks are your milestones, with the files, signatures and tests.

**Depends on:** WP33 (#283) and WP35 (#285) merged. WP33 restyles this page's island and defines `ct-more`; WP35 brings the mark you reuse. **WP38** ([the pane](wp38-station-pane.md), #294) starts after you and builds on your rows: a row is a real link today and stays one.

**Know before you start:**

- The boards are drawn with the kit as it was before WP33. Build to the refined look.
- Other systems' stations have no page. Their rows link to the Lines view at that stop (`/map/lines/?stop=<id>`); Caltrain's link to their pages as now. WP38 makes a plain click open the pane.
- The line card opens under a resting pointer. That is the owner's ask of 2026-12-30, not a regression of the 2026-12-15 ruling on the map's cards.
- `network.json` never enters a script. The island gets a list made at build time: names, lines and ids only.

## What to build

1. **The list's data, at build time** (`lib/stationsList.ts`): every system's lines in order with each line's stops, every station once, each station's link.
2. **Kit, each in its own commit:** `SystemTile` (the mark), three slots on `Chip`, two on `Search`, and `useShunt` in the motion runtime.
3. **The list by line,** in the HTML as links: groups, heads, rows with marks, the last group for stops on no line, the count, the fine print.
4. **The system chips and the search bar:** All and six systems, one chosen; the count in the bar; matching across systems with the match marked; the two empty states. Places and "Near me" keep today's behaviour.
5. **Shunt:** the list narrows in three beats, for typing, for a chip and for a line switch.
6. **The line card:** its rows of switches, its three ways in (hover, tap, keyboard) and its four ways out, on desktop and phone.
7. **Docs, pictures, `pnpm verify`.**

## Rules that hold

- Real elements: rows are `<a href>`, chips and switches are buttons, 44px targets, focus visible. Colour never says a system or a line alone: each has its name on screen or as `.ct-sr` text.
- Every number on the page is counted from the data at build time.
- `/stations/`'s first script stays under 45 KB gzip. Say the figure before and after in the PR, and the HTML's size before and after.
- Without script: every group and row is on the page, the form GETs `/stations?q=`, and no chip or card is shown (`ct-js-only`).
- Motion: Shunt, the card and the chips each have a reduced-motion twin; counts swap at once.

## You own

- `apps/web/src/lib/stationsList.ts` and its test (new); `apps/web/src/stations/` (new: `model.ts`, `List.tsx`, `SystemChips.tsx`, `LineCard.tsx`, `useLineCard.ts`, `Places.tsx`, their CSS modules and tests)
- `apps/web/src/islands/StationSearchIsland.tsx` and its module CSS; `apps/web/src/pages/stations/index.astro`
- `packages/ui/src/components/SystemTile/` (new), `Chip/**`, `Search/**`, `packages/ui/src/lib/motion/{shunt.ts,index.ts}`, `packages/ui/src/motion/preview.html`, their lines in `packages/ui/src/index.ts`, and their tests under `packages/ui/test/`
- `apps/web/e2e/stations-list.spec.ts` (new), and the lines of `e2e/focus-tabbar.spec.ts`, `e2e/station-picker.spec.ts` and `e2e/clock.spec.ts` that name this page's old words
- `docs/screens/stations.md` › The index, `docs/kit.md`, one clause in `CLAUDE.md` › Motion naming Shunt, `docs/handoff/stations-list.md`, your row in `docs/roadmap.md`

Not yours: `pages/stations/[id].astro`, the kit's SystemCard and SystemPicker (open a `kit` issue to move their tiles onto SystemTile), `apps/web/src/baymap/**` (read only), `lib/places.ts`.

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /stations/` green at both sizes in both themes.
- [ ] Unit tests pin `stationsList`, `groupsOf`, `tally`, `hit`, `shuntPlan`, `useShunt`, SystemTile, and the new slots on Chip and Search, as the plan gives them.
- [ ] `e2e/stations-list.spec.ts` at 1440×900 and 390×844: the plan's cases for the list, the chips, the search, the card by mouse, by touch and by keyboard, reduced motion, and without script.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with the card open and a line off.
- [ ] `/stations/`'s first script under 45 KB gzip; `network.json` in no script (`pnpm --filter @caltrip/web size`).
- [ ] Checked on the PR's Pages preview on a real phone: a tap opens the card, a tap elsewhere only closes it, the ferries' twelve scroll inside it.
- [ ] `docs/screens/stations.md` says what the index is now; `docs/handoff/stations-list.md` has the page beside boards 1, 2, 3, 4, 9 and 10 in both themes, every (call) it built and every difference from the boards.

PR titled "Stations: every system's stations, by line". Don't republish the Design System.

## Plan

One commit per task, in order; a step is one action with a result you can check. Paths are given by name, not line.

**Goal:** Stations lists every station of the six systems by line, each with its system's mark, narrowed by a system chip, by line switches and by search, with one motion for all three.

**Architecture:** The page stays static and HTML first. Astro's frontmatter builds a small list from the page's network (`baymap/server.ts` › `pageNetwork()`), and the island renders it to links at build time and again on hydration. All narrowing is one pure function from a filter (text, system, lines off) to groups; one hook, `useShunt`, holds the old groups on screen while their leavers Depart, then swaps. The line card is a page component built from the kit's Toggle, with its open and close rules in one hook.

**Tech Stack:** Astro 7, islands written for React and rendered by `preact/compat`, the kit (`packages/ui`, React 18 and 19), Vitest, Playwright.

**Design:** `docs/roadmap/stations.md` (above); boards 1 to 4, 9, 10 and 12 of `docs/design/stations/`.

## Global Constraints

- The six systems in `SYSTEMS`' order, named by `SYSTEM_NAME` (`@caltrip/data/network`); a system's lines in `byKeyName`'s order (`baymap/network.ts`); a line named by `lineLabel` and said in full by `lineSaid` (`baymap/lineLabel.ts`).
- A system's mark is `KIND_ICON`'s glyph on a tile in the system's colour token. Never an agency's logo or wordmark.
- A system's noun: Caltrain, BART and Regional rail "station", VTA light rail and Muni Metro "stop", Ferries "terminal" (as WP35's `systemFacts` words them).
- Copy, exactly: "On no line in this week's data"; "Every line here is switched off"; "Switch every line back on"; "No station matches “<text>”"; "Try fewer letters, or another system."; "Try fewer letters, another system, or switch its lines back on."; "All on"; "All off"; "Move away to close"; "Tap anywhere else to close"; "Stations and lines from 511's regional GTFS, built <date>."
- Lengths, all *start* values: rest before the card opens 150 ms (`DUR.rest`); card in 180 ms and 6px (`DUR.roll`); card out 120 ms and 4px; grace after leaving a chip 80 ms; Shunt's Depart 165 ms (`DUR.doors × departRatio`) and Arrive 220 ms (`DUR.doors`), both 8px.
- React 18 and 19 both: no `use()`, no ref-as-prop.
- `/stations/` under 45 KB gzip first script; `network.json` only in frontmatter.
- New CSS is the refined look: `ct-text-*` classes, no capitals by hand, links in ink, `ct-more` on standalone action links.

## Review Focus

- **Typing faster than the motion:** five keystrokes inside 165 ms leave the list showing the last text's rows, with no row of an earlier text left behind. Task 2's `useShunt` test and Task 5's browser test.
- **Text with accents or marks** ("san josé", "4th & king", "("): no error, accents folded, the match marked on the letters as written. Task 1's `hit` tests.
- **Every line of the chosen system off, with and without text:** the empty state with its button, never a blank page. Task 1's `groupsOf` test, Task 6's browser test.
- **A touch screen with a mouse attached, or a laptop with a touch screen:** hover opens only where `(hover: hover) and (pointer: fine)` matches; a touch tap follows the touch rules whatever the media query says. Task 6's browser test.
- **A system with no lines in this week's data** (`PageNetwork.empty`): its chip is disabled and says "Not in this week's data"; it has no card. Task 4's test.
- **320px wide, or text at 200%:** the chips scroll sideways, the card is as wide as the page and scrolls inside. Task 6's browser test.

---

### Task 1: The list's data and the rule that narrows it

**Files:**
- Create: `apps/web/src/lib/stationsList.ts`, `apps/web/src/lib/stationsList.test.ts`, `apps/web/src/stations/model.ts`, `apps/web/src/stations/model.test.ts`

**Interfaces:**
- Consumes: `PageNetwork`, `PageLine`, `PageStation` (`baymap/server.ts`, types only outside frontmatter), `byKeyName`, `lineLabel`, `lineSaid`, `fold` (`@caltrip/data/places/match`).
- Produces:

```ts
// lib/stationsList.ts: called from Astro frontmatter only
export type ListLine = { id: string; system: SystemId; label: string; said: string; color: string; ends: string; stops: number[] };
export type ListStation = { id: string; system: SystemId; name: string; href: string; change: SystemId[]; zone?: number; express?: true; unserved?: true };
export type StationsList = { built: string; lines: ListLine[]; stations: ListStation[] };
export function stationHref(s: { id: string; system: SystemId }): string;
export function endName(name: string): string;
export function stationsList(net: PageNetwork, caltrain: readonly { id: string; zone: number; served: boolean; express?: boolean }[]): StationsList;

// stations/model.ts: pure, in the island
export type Filter = { q: string; system: SystemId | "all"; off: ReadonlySet<string> };
export type Row = { key: string; station: number };
export type Group = { key: string; line: number | null; title: string; note: string; rows: Row[] };
export const NOUN: Record<SystemId, string>;
export function groupsOf(list: StationsList, f: Filter): Group[];
export function tally(list: StationsList, groups: Group[]): { shown: number; total: number; words: string };
export function hit(name: string, q: string): [before: string, match: string, after: string] | null;
export function linesOf(list: StationsList, system: SystemId): number[];
```

`stops` and `Row.station` index `stations`; `Group.line` indexes `lines`. A row's key is `"<line id>|<station id>"`, the loose group's rows `"loose|<station id>"`, a group's key `"g|<line id>"` or `"g|loose"`.

- [ ] **Step 1: Write the failing tests** on a small network of your own (two systems, one with two lines sharing a station, one stop on no line), as `baymap/network.test.ts` builds its own.

```ts
it("links Caltrain to its page and any other station to the Lines view", () => {
  expect(stationHref({ id: "millbrae", system: "caltrain" })).toBe("/stations/millbrae/");
  expect(stationHref({ id: "bart:embarcadero-bart", system: "bart" })).toBe("/map/lines/?stop=bart:embarcadero-bart");
});
it("names a line's end without the feed's trailing words", () => {
  expect(endName("Millbrae BART")).toBe("Millbrae");
  expect(endName("San Jose Diridon Station")).toBe("San Jose Diridon");
  expect(endName("UCSF / Chase Center")).toBe("UCSF / Chase Center");
});
it("orders systems, then lines by the key's order, each with its stops in travel order", () => {
  const l = stationsList(net, caltrain);
  expect(l.lines.map((x) => x.id)).toEqual(["caltrain", "bart:green", "bart:red"]);
  expect(l.lines[1].ends).toBe("Berryessa to Daly City");
  expect(l.stations).toHaveLength(net.stations.length);            // every station once
  expect(l.stations.find((s) => s.id === "stanford")).toMatchObject({ unserved: true });
});
it("lists a station under each of its lines, and a stop on no line last", () => {
  const g = groupsOf(list, { q: "", system: "all", off: new Set() });
  expect(g.map((x) => x.title)).toEqual(["Caltrain", "BART · Green", "BART · Red", "On no line in this week's data"]);
  expect(g.filter((x) => x.rows.some((r) => list.stations[r.station].id === "bart:shared")).length).toBe(2);
  expect(tally(list, g)).toEqual({ shown: list.stations.length, total: list.stations.length, words: `${list.stations.length} in all` });
});
it("narrows by system, by lines switched off and by text, together", () => {
  expect(groupsOf(list, { q: "", system: "bart", off: new Set(["bart:red"]) }).map((x) => x.title)).toEqual(["BART · Green"]);
  expect(groupsOf(list, { q: "", system: "bart", off: new Set(["bart:red", "bart:green"]) })).toEqual([]);
  const g = groupsOf(list, { q: "san", system: "all", off: new Set() });
  expect(g.every((x) => x.rows.every((r) => /san/i.test(list.stations[r.station].name)))).toBe(true);
  expect(tally(list, g).words).toBe(`of ${list.stations.length}`);
});
it("a line switched off never hides the loose group, and a text can", () => {
  expect(groupsOf(list, { q: "", system: "all", off: new Set(["bart:red"]) }).at(-1)!.key).toBe("g|loose");
});
it("marks the match on the letters as written, accents folded, and survives marks", () => {
  expect(hit("San José Diridon", "jose")).toEqual(["San ", "José", " Diridon"]);
  expect(hit("4th & King", "& k")).toEqual(["4th ", "& K", "ing"]);
  expect(hit("Millbrae", "(")).toBeNull();
  expect(hit("Millbrae", "")).toBeNull();
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/web test stationsList model`: FAIL.
- [ ] **Step 3:** Write both modules. `ends` is the first and last stop's `endName`, joined by " to ". `tally.shown` counts distinct stations. `hit` matches on `fold`ed text and cuts the original at the same offsets; where folding changes a name's length, return the whole name as the match rather than cut wrongly.
- [ ] **Step 4:** Run: PASS. Commit `stations: the list of every system by line, and the rule that narrows it`.

### Task 2: The kit's four additions

Four commits, each with its README, `preview.html` and test.

**Files:**
- Create: `packages/ui/src/components/SystemTile/{SystemTile.tsx,SystemTile.module.css,README.md,preview.html}` (preview line 1 `<!-- @dsCard group="Map" height=220 -->`, SystemCard's group), `packages/ui/src/lib/motion/shunt.ts`, `packages/ui/test/{systemtile,chip-slots,search-slots,motion-shunt}.test.tsx`
- Modify: `Chip/Chip.tsx` and its CSS, README and preview; `Search/Search.tsx` and its CSS, README and preview; `lib/motion/index.ts`; `packages/ui/src/motion/preview.html`; `packages/ui/src/index.ts`

**Interfaces:**
- Produces:

```ts
export type SystemTileProps = { system: SystemKey; size?: 20 | 24 | 28 | 32; className?: string };
export function SystemTile(props: SystemTileProps): JSX.Element;      // aria-hidden; the glyph is KIND_ICON[system]

// ChipProps gains:
leading?: ReactNode;    // in place of the dot (a SystemTile); `color` is then ignored
detail?: string;        // after the count, ink-2: "4 of 6 lines"; appended to the accessible name
trailing?: ReactNode;   // after the check, aria-hidden (a chevron)

// SearchProps gains:
status?: ReactNode;     // inside the field, before Clear: the island's count
after?: ReactNode;      // inside the bar, after Clear: one more control

export function shuntPlan(before: readonly string[], after: readonly string[]): { leave: string[]; stay: string[]; arrive: string[] };
export function useShunt<T>(next: T, keysOf: (value: T) => readonly string[]): { shown: T; leaving: ReadonlySet<string>; arriving: ReadonlySet<string> };
```

- [ ] **Step 1: Write the failing tests.**

```tsx
it("SystemTile draws each system's vehicle on its colour, hidden from a screen reader", () => {
  for (const s of ["caltrain", "bart", "vta", "muni", "ferry", "rail"] as const) {
    const el = html(<SystemTile system={s} />).firstElementChild!;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.className).toContain(s);
  }
});
it("a Chip with a leading mark has no dot, and says its detail in its name", () => {
  const b = html(<Chip label="BART" count={50} detail="4 of 6 lines" leading={<SystemTile system="bart" size={24} />} pressed onPress={() => {}} />).querySelector("button")!;
  expect(b.getAttribute("aria-pressed")).toBe("true");
  expect(b.getAttribute("aria-label") ?? b.textContent).toMatch(/BART.*50.*4 of 6 lines/);
  // and the line-colour dot `color` would draw is not there: one leading element, the tile
});
it("Search shows a status and one more control inside its bar", () => {
  const f = html(<Search value="" onChange={() => {}} status={<span id="n">298 in all</span>} after={<button type="button">Near me</button>} />).querySelector("form")!;
  expect(f.querySelector("#n")!.textContent).toBe("298 in all");
  expect([...f.querySelectorAll("button")].map((x) => x.textContent)).toContain("Near me");
});
it("shuntPlan says who leaves, who stays in the new order, and who arrives", () => {
  expect(shuntPlan(["a", "b", "c"], ["c", "d", "a"])).toEqual({ leave: ["b"], stay: ["c", "a"], arrive: ["d"] });
});
it("useShunt holds the old value while its leavers go, then shows the new one with its arrivals", () => {
  // fake timers and a small host component in createRoot, as motion-hooks.test.tsx does. next ["a","b"] → ["a","c"]:
  // at 0 ms shown is ["a","b"], leaving {b}; at 165 ms shown is ["a","c"], arriving {c}; at 165 + 220 ms arriving is empty
});
it("a change during the Depart replaces the pending one", () => {
  // ["a","b"] → ["a"] at 0, → ["c"] at 60 ms: at 165 ms shown is ["c"], never ["a"]
});
it("with nothing leaving it swaps at once; under reduced motion it always does", () => {
  // ["a"] → ["a","b"]: shown is ["a","b"] in the same commit, arriving {b}; reduced motion: both sets empty
});
```

- [ ] **Step 2:** `pnpm --filter @caltrip/ui test systemtile chip-slots search-slots motion-shunt`: FAIL.
- [ ] **Step 3:** Build them. SystemTile takes its colours from the per-system classes SystemCard's module uses (`--ct-system-*`, `ink` for Caltrain) and the glyph in `surface`; radius 6 at 20 and 24, 9 at 28 and 32. `useShunt` reads `DUR.doors`, `departRatio` and `reducedMotion` from `./values`; it does not move anything itself: stayers move by Carry, which the list already does by key.
- [ ] **Step 4:** Add Shunt to the motion preview: a list of eight names with a field that narrows it. Run the tests: PASS. `pnpm ds:build` green.
- [ ] **Step 5:** Four commits: `kit: SystemTile`, `kit: Chip takes a leading mark, a detail and a trailing glyph`, `kit: Search takes a status and one more control`, `kit: Shunt, how a list narrows`.

### Task 3: The list by line, as links

**Files:**
- Create: `apps/web/src/stations/List.tsx`, `List.module.css`, `apps/web/e2e/stations-list.spec.ts`
- Modify: `apps/web/src/pages/stations/index.astro`, `apps/web/src/islands/StationSearchIsland.tsx` (props become `{ list: StationsList; stations: StationItem[] }`; the place and near-you parts move, unchanged, to `apps/web/src/stations/Places.tsx`)

**Interfaces:**
- Consumes: `stationsList`, `groupsOf`, `NOUN`, `SystemTile`, `CarryItem`.
- Produces: `List({ list, groups, q, leaving, arriving }: { list: StationsList; groups: Group[]; q: string; leaving: ReadonlySet<string>; arriving: ReadonlySet<string> })`. Each row is `<li data-row={key}>` holding one `<a href>`; each group a `<section aria-label>` with an `<h2>`.

- [ ] **Step 1: Write the failing spec.**

```ts
test("every station of six systems is on the page, by line", async ({ page }) => {
  // goto /stations/: h1 "Stations"; the count line's figure equals the number of distinct row hrefs;
  // the first group is "Caltrain" and its first row "San Francisco" links to /stations/san-francisco/ and says "Zone 1";
  // a group named "BART · Red" exists and its rows link to /map/lines/?stop=bart:…; the last group is "On no line in this week's data"
});
test("a row names its system and where a rider can change, in words", async ({ page }) => {
  // the Millbrae row under Caltrain has the accessible name matching /Caltrain: Millbrae.*change for BART.*Zone 2/
});
test.describe("without script", () => { test.use({ javaScriptEnabled: false });
  test("the list is all there, and no chip or card", async ({ page }) => { /* same counts; no group "Systems" visible */ }); });
```

- [ ] **Step 2:** `pnpm build:e2e && pnpm e2e stations-list`: FAIL.
- [ ] **Step 3:** In `index.astro` build the list in frontmatter (`stationsList(pageNetwork(), …)` with Caltrain's zone, `served` and `express` from `lib/schedule`) and pass it to the island; the page's count line reads its figures from the list. Keep `<Base tab="stations">` and the page's width rule, widened to the frame from 960px.
- [ ] **Step 4:** Build `List`. A group's head: a 16px dot in the line's colour (the system's token where the line has none), the title, the ends, the count with `NOUN`. A row: `SystemTile` at 24, `.ct-sr` "<system>:", the name with `hit`'s match in `<mark>` (weight 700 and an underline), the other systems' tiles at 20 with `.ct-sr` "change for BART and VTA light rail", this system's other lines here as 10px dots with `.ct-sr` "also Red and Yellow", then "Zone 2" or "No regular service". Caltrain's names keep `data-vt="station"`. Columns from 960px, as the old list had them. Rows are `CarryItem`s keyed by their row key.
- [ ] **Step 5:** Fix the three older specs' selectors where they name "Zone" headings or the old label. `pnpm e2e stations-list focus-tabbar station-picker clock` green. Commit `stations: every system's stations by line, as links`.

### Task 4: The system chips and the search bar

**Files:**
- Create: `apps/web/src/stations/SystemChips.tsx`, `SystemChips.module.css`
- Modify: `apps/web/src/islands/StationSearchIsland.tsx` and its CSS

**Interfaces:**
- Consumes: `Chip` with its new slots, `SystemTile`, `Search` with `status` and `after`, `groupsOf`, `tally`, `linesOf`.
- Produces: `SystemChips({ list, filter, empty, onSystem, wrap }: { list: StationsList; filter: Filter; empty: readonly SystemId[]; onSystem: (s: SystemId | "all") => void; wrap?: (system: SystemId, chip: ReactNode) => ReactNode })`: a `role="group"` named "Systems". `wrap` is Task 6's seam for the card's pointer and key handlers.

- [ ] **Step 1:** Add to the spec, failing:

```ts
test("All is chosen at first; a system's chip narrows the list and says how many", async ({ page }) => {
  // group "Systems": seven buttons in order All, Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail; All aria-pressed="true";
  // press BART: only "BART · …" groups remain; the bar's status reads "<n> of <total>"; press All: "<total> in all"
});
test("typing narrows across systems and marks the match", async ({ page }) => {
  // type "san": every visible row's name contains "san"; each has a <mark> whose text folds to "san"; rows of more than one system show
});
test("nothing matching says so; Enter with one match opens it", async ({ page }) => {
  // "zzzz": 'No station matches “zzzz”' and "Try fewer letters, or another system."; "millbr" then Enter: URL is /stations/millbrae/
});
test("?q= in the address fills the field", async ({ page }) => { /* goto /stations/?q=palo: field value "palo", list narrowed */ });
test("Near me asks only on a press and says the nearest station", async ({ page }) => { /* geolocation granted at Palo Alto: status names Palo Alto; the Near you card shows */ });
test("at 390 the chips scroll sideways and the chosen one is in view", async ({ page }) => { /* press Regional rail via keyboard: its box is inside the viewport */ });
```

- [ ] **Step 2:** Build the chips. Each is a kit Chip, `pressed` when chosen, `leading` its SystemTile at 24 (All has none), `count` its stations, `name` "<system>, <n> <noun>s". A system in `empty` is `disabled` with `detail` "Not in this week's data". Under 600px the row scrolls sideways with no wrap, and choosing a chip scrolls it into view.
- [ ] **Step 3:** Rebuild the bar on the kit's Search: label "Search stations, stops and places", placeholder "Station, stop, city or ZIP", `status` the tally in the mono face in a `role="status"` element that is always mounted, `after` the "Near me" button (today's `findMe`, its `aria-disabled` while asking and its status line unchanged). The filter is one `useState<Filter>`; the list shows `groupsOf(list, filter)`. The two empty states under the list. Places render from `Places.tsx` under the list as before.
- [ ] **Step 4:** `pnpm e2e stations-list` green for these. Commit `stations: a chip for each system, and the count in the search bar`.

### Task 5: Shunt on the list

**Files:**
- Modify: `apps/web/src/islands/StationSearchIsland.tsx`, `apps/web/src/stations/List.tsx`, `List.module.css`

**Interfaces:**
- Consumes: `useShunt`, `carry`, `brake`, the kit's `ct-arrive` and `ct-depart` classes.

- [ ] **Step 1:** Add to the spec, failing:

```ts
test("narrowing moves in three beats and ends on the right rows", async ({ page }) => {
  // press BART: within 100 ms a Caltrain row still exists and carries the leaving state ([data-leaving]); by 600 ms no Caltrain row exists
  // and a BART row has no running animation (el.getAnimations().length === 0)
});
test("typing faster than the motion ends on the last text", async ({ page }) => {
  // type "s","a","n"," ","j" 20 ms apart: after 800 ms every row's name folds to contain "san j"; no row carries [data-leaving]
});
test("with reduced motion the list changes at once", async ({ page }) => {
  // emulateMedia reducedMotion: press BART: in the next frame no Caltrain row exists and no element has a running animation
});
```

- [ ] **Step 2:** Wire it. `useShunt(groups, keys)` where `keys` lists group keys and row keys; render `shown`; a row or group head in `leaving` gets `data-leaving` and `ct-depart`, one in `arriving` gets `ct-arrive`. Rows are inert while leaving. After each commit, Carry only the rows that start or end within one screen of the viewport (`carry(el, key)`, its length from `brake` of the distance); the rest land at once. The tally and the chips' counts swap at once.
- [ ] **Step 3:** `pnpm e2e stations-list` green. Commit `stations: the list narrows with Shunt`.

### Task 6: The line card

**Files:**
- Create: `apps/web/src/stations/LineCard.tsx`, `LineCard.module.css`, `apps/web/src/stations/useLineCard.ts`, `apps/web/src/stations/useLineCard.test.tsx`
- Modify: `apps/web/src/islands/StationSearchIsland.tsx`, `SystemChips.tsx`

**Interfaces:**
- Consumes: `Toggle`, `SystemTile`, `usePresence`, `linesOf`, `DUR`.
- Produces:

```ts
export type LineCardApi = {
  open: SystemId | null;                                   // whose card is showing
  leaving: boolean;
  chip(system: SystemId): { onPointerEnter(e: PointerEvent): void; onPointerLeave(e: PointerEvent): void; onKeyDown(e: KeyboardEvent): void };
  card: { onPointerEnter(): void; onPointerLeave(e: PointerEvent): void; onKeyDown(e: KeyboardEvent): void };
  pressed(system: SystemId | "all", pointerType: string): void;   // a chip was pressed
  scrolled(top: number): void;                             // the page scrolled
  quiet(): void;                                           // the next scroll is the list settling, not the rider
  close(focusBack?: boolean): void;
};
export function useLineCard(multi: ReadonlySet<SystemId>): LineCardApi;
export function LineCard(p: { list: StationsList; system: SystemId; off: ReadonlySet<string>; leaving: boolean; anchor: HTMLElement | null; touch: boolean; onSwitch(lines: readonly string[], on: boolean): void; handlers: LineCardApi["card"]; onGone(): void }): JSX.Element;
```

- [ ] **Step 1: Write the failing unit tests** (fake timers):

```tsx
it("opens after 150 ms of rest on a chip with several lines, and not on one without", () => { /* enter bart (mouse): open null at 149, "bart" at 150; enter caltrain: stays null */ });
it("moving to another such chip swaps at once", () => { /* open bart; enter muni: open "muni" with no wait */ });
it("leaving the chip closes after 80 ms unless the card is entered; leaving the card closes at once", () => {});
it("a touch pointer never opens it by entering", () => { /* enter with pointerType "touch": null after 500 ms */ });
it("a press chooses and opens at once; by touch a second press on the open chip closes it", () => {});
it("a scroll of more than 12px closes it, but not one that follows quiet()", () => {});
it("Escape closes and asks for focus back; ArrowDown on the chip asks for focus in the card", () => {});
```

- [ ] **Step 2:** Add to the spec, failing:

```ts
test("with a mouse: rest on BART opens its lines; moving away closes them", async ({ page }) => {
  // hover BART: no group "BART lines" at 80 ms, one at 400 ms with "6 of 6 on" (figures from the page) under the chip's left edge;
  // move onto the card: still there; move to the list: gone within 400 ms. Hover Caltrain: none.
});
test("a line switched off leaves the list and the chip says so", async ({ page }) => {
  // open BART's card, switch "Grey" off: its switch is aria-checked="false"; no "BART · Grey" group; chip reads "5 of 6 lines"; the card is still open;
  // "All off": the empty state "Every line here is switched off" only once BART is chosen; "Switch every line back on" restores six groups
});
test("the switches hold while another system is chosen", async ({ page }) => { /* Grey off, press Muni Metro, press BART: Grey still off */ });
test("sliding from BART to Muni Metro moves one card and swaps its rows", async ({ page }) => { /* title "Muni Metro lines"; one group element throughout */ });
test("the ferries' twelve scroll inside the card, which stays inside the page", async ({ page }) => { /* 12 switches; card's right edge ≤ viewport width */ });
test("by keyboard: Enter opens, Down goes in, Space switches, Escape returns", async ({ page }) => { /* focus ends on the chip */ });
test("by touch at 390: a tap opens, a tap elsewhere only closes, the next tap opens a row", async ({ browser }) => {
  // hasTouch context: tap Muni Metro: chosen and card open, "6 of 6 on"; tap a row: card gone, URL unchanged; tap the row again: URL is the row's href
  // tap Muni Metro again: card open; swipe the list 40px: card gone
});
test("at 320 wide the card is the page's width and scrolls inside", async ({ page }) => {});
test("a laptop with a touch screen: a mouse hover opens it, a touch tap follows the touch rules", async ({ browser }) => {});
```

- [ ] **Step 3:** Build the hook and the card. The card is a `role="group"` named "<system> lines", a sibling of the chips' group, positioned under its chip's left edge and kept inside the row's width (`transition: left` so it Glides between chips; under 600px it spans the page). Its box starts at the chip's lower edge with 8px of padding above the visible card, so the pointer crosses no gap. Head: SystemTile, "<system> lines", "<n> of <m> on". Each row: a 16px dot in the line's colour and a kit Toggle with `label` the line's `label` and `description` its `ends`. The list is at most 372px tall (312 under 600px) and scrolls. Foot: "All on" and "All off" as buttons that are `aria-disabled`, not `disabled`, when they would change nothing, then the hint. It Arrives and Departs by `usePresence`.
- [ ] **Step 4:** Wire it in the island: `filter.off` changes through one function that calls `quiet()` first; a press outside the chips and the card closes it (a capture `pointerdown` on the document); by touch that press is swallowed so the tap opens nothing; Escape closes it from anywhere when nothing else is open. A chip with a card gets `trailing` a 16px chevron, `detail` "<n> of <m> lines" when some are off, and a `name` ending ", <m> lines, switches shown" or "hidden".
- [ ] **Step 5:** `pnpm --filter @caltrip/web test useLineCard` and `pnpm e2e stations-list` green. Commit `stations: a card of line switches on each system with several lines`.

### Task 7: Docs, pictures, the whole check

**Files:**
- Create: `docs/handoff/stations-list.md` from `docs/handoff/TEMPLATE.md`, pictures in `docs/handoff/stations-list/`
- Modify: `docs/screens/stations.md` › The index, `docs/kit.md` (SystemTile; Chip's and Search's slots; Shunt), `CLAUDE.md` › Motion (one clause: "Shunt is how a list narrows: its leavers Depart, the rest Carry, the newcomers Arrive"), `docs/roadmap.md` (WP37's row out of Open packages)

- [ ] **Step 1:** Rewrite `docs/screens/stations.md` › The index: the list by line, the marks, the chips, the card's three ways in and four ways out, the search bar, Shunt, without script. Keep Places and Use my location, with "Near me" as its name.
- [ ] **Step 2:** `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /stations/ --out docs/handoff/stations-list`. Add pictures with the card open at both sizes in both themes. The handoff has the script and HTML figures before and after, every (call) built, and each difference from boards 1 to 4, 9 and 10.
- [ ] **Step 3:** Open a `kit` issue: SystemCard and SystemPicker draw their own tiles; move them onto SystemTile.
- [ ] **Step 4:** Commit `docs: Stations lists every system`. Open the PR "Stations: every system's stations, by line". Say in it that `CLAUDE.md` gained a motion verb, for the owner to confirm.
