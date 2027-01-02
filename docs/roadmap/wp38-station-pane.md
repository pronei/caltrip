# WP38 Stations: a pane for any station, photo first

Labels: `screen`, `kit`, `a11y`, `data`. Branch: `thread/station-pane` from `main`. Agent: any; the history and focus rules want care. Issue: #294.

**Built.** The plan this came from, `docs/roadmap/stations.md`, is gone: what is still true of it is in [`docs/screens/stations.md`](../screens/stations.md) › The pane, [`docs/facts.md`](../facts.md) › Station photos and [`docs/roadmap.md`](../roadmap.md) › Waiting on the owner. Its full text is in git before this package.

You are one thread making a row on Stations open its station beside the list. From 900px a pane 480px wide comes from the right over a scrim; below 900px it is a full-height sheet. It shows the station's photo, its name, the alerts that name it, its next departures (Caltrain) or its lines (every other system), where a rider can change, and how to find it. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design [`docs/screens/stations.md`](../screens/stations.md) › The pane, Photos, The map picture, Motion and What the boards can't show; boards 5 to 8, 11 and 12 in [`docs/design/stations/`](../design/stations/README.md) and the prototype `source/Main.dc.html`; `docs/screens/stations.md`; the kit Sheet's `README.md`; and the plan at the foot of this file: its tasks are your milestones.

**Depends on:** WP37 ([the list](wp37-stations-list.md), #293) merged: you open the pane from its rows and use its `StationsList`, `SystemTile` and `endName`.

**Know before you start:**

- **No time is shown for BART, VTA, Muni, ferries or regional rail.** The boards show "live from 511" pills on their lines; don't build them. Their pane lists the lines and says "Caltrip has no departure times for BART yet." The seam for times is the live service's `stop/<id>` view (WP25, #232); leave a place, build nothing.
- **The map picture is not yours.** "Find it" is links and coordinates, with the picture's place left above them (`docs/roadmap/stations.md` › The map picture).
- **A station without a photo has no photo block.** The boards' "Photo to come" is a mockup's placeholder.
- **The alert and the facts on board 8 are illustrative.** Production shows the live service's alerts for the station, or no section, and no "At the station".
- A row stays a link. A plain click opens the pane; a click with a modifier, a middle click and no script all follow the link.

## What to build

1. **Kit, in its own commit:** the Sheet takes a `scrim` (modal at any side, the page behind covered and inert) and a `size` of `wide` (480px).
2. **A small file for each station** (`/stations/pane/<system>/<slug>.json`, made at build time): its place, tags, lines, the stations to change to, Caltrain's bus and shuttle routes, the board's empty words, its photo.
3. **The pane's shell:** opened by a row, carried by the address (`?station=`), closed by Close, Escape, the scrim and Back; focus in and back; its code a chunk fetched on the first open; what it shows while its file loads and when it can't.
4. **Caltrain's sections:** Plan from and to here, alerts, the next three departures each way with the board's source line, the routes.
5. **Other systems' sections:** the lines here and the honest sentence; and for every system, the stations to change to, each opening its own pane.
6. **Find it:** two map links, the coordinates, Caltrip's own map.
7. **Photos:** a hand-kept list of chosen pictures, a tool that fetches and crops them with their credits, the five already chosen and Caltrain's other stations, the credit on the picture.
8. **Docs, pictures, `pnpm verify`.**

## Rules that hold

- The pane is a dialog with the station's name as its title; focus moves in on open and back to the row on close; Tab stays inside; nothing behind it can be reached.
- Every time shown is the published timetable's or 511's and says which, in the board's words. Nothing illustrative outside scenario mode.
- `/stations/`'s first script grows by no more than 1 KB: the pane, its board code and the live client load on the first open. Say the figures in the PR.
- Nothing is fetched from another site when a pane opens. Photos are served by Caltrip.
- Motion: the pane and its scrim are Doors; reduced motion, both are simply there. The pane's times never fade.

## You own

- `packages/ui/src/components/Sheet/**` and `packages/ui/test/sheet-scrim.test.tsx`
- `apps/web/src/lib/stationPane.ts` and its test (new); `apps/web/src/pages/stations/pane/[system]/[slug].json.ts` (new)
- `apps/web/src/stations/{StationPane,PaneDepartures,PaneLines,PaneConnections,PanePhoto,FindIt}.tsx`, `pane.ts`, their CSS modules and tests (new); the click handling in `apps/web/src/stations/List.tsx` and the pane's state in `islands/StationSearchIsland.tsx`
- The lines of `apps/web/src/pages/stations/[id].astro` that move its empty-board words and its connection cards into `lib/stationPane.ts`, so the page and the pane say the same thing
- `tools/photos/**` (new), `apps/web/public/stations/photos/**` (new), `apps/web/src/stations/photos.json` (written by the tool), the root script `photos`
- `apps/web/e2e/stations-pane.spec.ts` (new)
- `docs/screens/stations.md` (a new section, The pane), `docs/kit.md` › Sheet, `docs/facts.md` (Station photos), one clause in `CLAUDE.md` › Motion naming Scrim, `docs/handoff/station-pane.md`, your row in `docs/roadmap.md`

Not yours: `apps/web/src/pages/sw.js.ts`, `services/live/**`, `apps/web/src/baymap/**` (read only), `lib/board.ts` and `lib/trips.ts` (use them as they are).

## Owner steps

- **Before Task 7 runs its tool:** say on the issue what contact the tool's User-Agent may carry (Wikimedia asks automated clients for one). Without an answer the thread runs it by hand with `caltrip-photos/1` and no contact, one request a second.
- **By merging** you accept `sharp` as a development dependency of `tools/photos`. It is already in the lockfile through Astro (0.35.5), so nothing new is downloaded, and no build runs the tool.
- **Two calls about photos stand until you change them** (`docs/roadmap/stations.md` › Photos): a train in its operator's colours may be in a picture; a picture whose subject is a recognisable person is not used.

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /stations/,/stations/?station=millbrae` green at both sizes in both themes.
- [ ] Unit tests pin `paneFile`, `paneUrl`, `stationFromAddress`, the photo list's rules and the Sheet's scrim, as the plan gives them.
- [ ] `e2e/stations-pane.spec.ts` at 1440×900 and 390×844: the plan's cases for opening and closing, the address and Back, focus, both kinds of station, failure, the photo, reduced motion and without script.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with Millbrae's pane and a BART station's pane open.
- [ ] `/stations/`'s first script within 1 KB of WP37's figure and under 45 KB; `network.json` in no script.
- [ ] Every photo has an author, a licence from the list, its Commons page and hand-written alt text; `docs/facts.md` says where they come from and how one is taken down.
- [ ] Checked on the PR's Pages preview with a mouse, a keyboard and a real phone: the sheet at 390, the phone's Back closing it, a photo over a slow connection.
- [ ] `docs/screens/stations.md` › The pane says what was built; `docs/handoff/station-pane.md` has the pane beside boards 5, 6, 7, 8 and 11, every (call) built and every difference from the boards.

PR titled "Stations: a pane for any station, photo first". Don't republish the Design System.

## Plan

One commit per task, in order. Paths are given by name, not line.

**Goal:** Any station on Stations opens beside the list, with its photo, what leaves from it or which lines stop at it, where to change, and how to find it.

**Architecture:** Each station gets one small JSON file at build time, so the pane fetches a few hundred bytes and no script ever holds the network. The pane is the kit's Sheet, made modal with a scrim, and its code is one chunk imported on the first open. Its state is the address: `?station=<id>` opens it, and one history entry closes it with Back. Caltrain's departures reuse the station page's own loaders (`lib/trips.ts` › `loadOrigin`, `lib/board.ts` › `boardAt` and `liveBoard`) and the live client; every other system's sections are static. Photos are chosen by hand in one list, fetched and cropped by a tool that is run by hand, and committed.

**Tech Stack:** Astro 7 static endpoints (as `pages/schedule/[station].json.ts`), islands written for React and rendered by `preact/compat`, the kit, Vitest, Playwright; `sharp` in `tools/photos` only, at the version the lockfile already has.

**Design:** [`docs/screens/stations.md`](../screens/stations.md); boards 5 to 8, 11 and 12 of `docs/design/stations/`.

## Global Constraints

- A station's id is the network file's (`millbrae`, `bart:embarcadero-bart`). Its file is `/stations/pane/<system>/<slug>.json`, where the slug is the id after its colon, or the whole id for Caltrain.
- Copy, exactly: "Plan from here"; "Plan to here"; "Full board"; "Lines here"; "Connections"; "Find it"; "Open in Google Maps"; "Apple Maps"; "Caltrip has no departure times for <system> yet."; "Station details need a connection the first time."; "Close station details" (the scrim's name); the credit "Photo: <author> · <licence>, <year> · Wikimedia Commons · cropped".
- Map links: `https://www.google.com/maps/search/?api=1&query=<lat>,<lon>` and `https://maps.apple.com/?ll=<lat>,<lon>&q=<name>`, coordinates to five decimals in the links and four on screen, in the mono face.
- Departures: the next three each way inside the board's own window (`boardAt`'s 90 minutes ahead), with 511's changes through `liveBoard`.
- Photos: 960 × 540 WebP, at most 140 KB each; licences public domain, CC0, CC BY and CC BY-SA only.
- The scrim is `ink` at 40%, the kit Dialog's backdrop value.
- Lengths, *start* values: pane in 220 ms and 24px from the right (`DUR.doors`), out in 165 ms; the scrim Rolls over the same lengths.
- React 18 and 19 both. New CSS is the refined look.

## Review Focus

- **`?station=` that names no station** ("millbra", "bart:", a station the data lost): no pane, the address put right with `replaceState`, no error. Task 3's tests.
- **A click with Ctrl, Cmd or Shift, or a middle click, on a row:** the link's own page in its own tab, and no pane. Task 3's browser test.
- **Back after going from one pane to another through Connections:** one press closes the pane; it doesn't walk back through the first. Task 5's browser test.
- **The station's file or the timetable file can't be fetched** (offline, a 404): the name, the system and "Station details need a connection the first time." with the row's own link; opening it again tries again. Task 3's browser test.
- **The photo can't be fetched:** the block goes, with no broken image. Task 7's browser test.
- **No live service, or one that hasn't answered:** timetable rows after 1.5 s at the latest, with the timetable's source line. Task 4's browser test.
- **Stanford,** which no train calls at: no departures, "No regular service" in the board's words. Task 4's test.
- **The window crossing 900px with the pane open** (a tablet turned): it stays open in its other form, focus kept. Task 3's browser test.

---

### Task 1: The Sheet takes a scrim and a wider pane

**Files:**
- Modify: `packages/ui/src/components/Sheet/{Sheet.tsx,Sheet.module.css,README.md,preview.html}`
- Create: `packages/ui/test/sheet-scrim.test.tsx`

**Interfaces:**
- Produces, on `SheetProps`:

```ts
scrim?: boolean;          // modal at any side and height: aria-modal, Tab kept inside, the page behind covered and inert
size?: "pane" | "wide";   // the right panel's width: 400px (default) or 480px
```

- [ ] **Step 1: Write the failing test** (as `packages/ui/test/surfaces.test.tsx` renders the Sheet):

```tsx
it("with a scrim the right panel is a modal dialog over a covered page", () => {
  // render <Sheet open side="right" size="wide" scrim title="Millbrae" onClose={close}>…</Sheet>
  // the dialog has aria-modal="true"; an element [data-sheet-scrim] comes before it; a click on it calls close once
});
it("Tab stays inside, and Escape closes", () => { /* focus the last control, Tab: focus is on the first; Escape: close called */ });
it("without scrim nothing changes", () => { /* side="right": no [data-sheet-scrim], no aria-modal */ });
it("the scrim leaves with the sheet", () => { /* open → false: [data-sheet-scrim] stays until the sheet's Depart ends, then is gone */ });
```

- [ ] **Step 2:** `pnpm --filter @caltrip/ui test sheet-scrim`: FAIL.
- [ ] **Step 3:** Build it. The scrim is a real element, a sibling before the sheet, `aria-hidden`, fixed over the viewport. While a scrim sheet is open the document doesn't scroll and doesn't shift (`scrollbar-gutter: stable`). The right panel with a scrim Arrives from the right by 24px and Departs back; the scrim Rolls its opacity over the same lengths. Reduced motion: both at once.
- [ ] **Step 4:** PASS; README and preview show a scrim pane at both sizes and in dark. `pnpm ds:build` green. Commit `kit: Sheet takes a scrim and a wider pane`.

### Task 2: A file for each station

**Files:**
- Create: `apps/web/src/lib/stationPane.ts`, `apps/web/src/lib/stationPane.test.ts`, `apps/web/src/pages/stations/pane/[system]/[slug].json.ts`
- Modify: `apps/web/src/pages/stations/[id].astro` (its `emptyFor` and its connection cards now come from `stationPane.ts`; its output is unchanged)

**Interfaces:**
- Consumes: `pageNetwork()`, `changesOf`, `PageNetwork` (`baymap/server.ts`); `gtfsConnections` (`map/connections.ts`); `endName`, `stationHref` (WP37); `lineLabel`, `lineSaid`; `photos.json` (Task 7; an empty object until then).
- Produces:

```ts
export type PanePhoto = { src: string; alt: string; by: string; licence: string; licenceUrl: string; page: string; year?: number };
export type PaneLine = { label: string; said: string; color: string; ends: string };
export type PaneNear = { id: string; system: SystemId; name: string; lines: string[] };
export type PaneRoute = { abbr: string; name: string; summary: string; href?: string };
export type PaneEmpty = { title: string; body: string };
export type PaneFile = {
  id: string; system: SystemId; name: string; href: string; at: [lon: number, lat: number];
  tags: string[]; lines: PaneLine[]; near: PaneNear[];
  routes?: PaneRoute[]; routesNote?: string; empty?: { nb: PaneEmpty; sb: PaneEmpty };
  photo?: PanePhoto;
};
export function paneUrl(s: { id: string; system: SystemId }): string;
export function paneFile(net: PageNetwork, id: string): PaneFile | undefined;
export function emptyBoard(station: { id: string; name: string }, dir: "nb" | "sb"): PaneEmpty;
export function routeCards(stationId: string): { cards: PaneRoute[]; also: string; note: string };
```

- [ ] **Step 1: Write the failing tests** (a small network, as WP37's Task 1 and `baymap/network.test.ts`):

```ts
it("names each station's file by system and slug", () => {
  expect(paneUrl({ id: "millbrae", system: "caltrain" })).toBe("/stations/pane/caltrain/millbrae.json");
  expect(paneUrl({ id: "bart:embarcadero-bart", system: "bart" })).toBe("/stations/pane/bart/embarcadero-bart.json");
});
it("tags a Caltrain station by zone, service and where to change", () => {
  expect(paneFile(net, "millbrae")!.tags).toEqual(["Zone 2", "Express stop", "Change for BART"]);
  expect(paneFile(net, "stanford")!.tags).toContain("No regular service");
});
it("tags another system's station by its lines", () => {
  expect(paneFile(net, "bart:shared")!.tags[0]).toBe("2 lines");
  expect(paneFile(net, "bart:shared")!.lines.map((l) => l.label)).toEqual(["Green", "Red"]);
});
it("lists the nearest station of each system a rider can change to", () => {
  expect(paneFile(net, "millbrae")!.near).toEqual([{ id: "bart:millbrae-bart", system: "bart", name: "Millbrae", lines: ["Red", "Yellow"] }]);
});
it("gives Caltrain its routes and the board's empty words, and others neither", () => {
  expect(paneFile(net, "millbrae")!.empty!.nb.title).toMatch(/northbound/i);
  expect(paneFile(net, "bart:shared")!.routes).toBeUndefined();
});
it("has no file for an id that isn't a station", () => { expect(paneFile(net, "millbra")).toBeUndefined(); });
```

- [ ] **Step 2:** `pnpm --filter @caltrip/web test stationPane`: FAIL.
- [ ] **Step 3:** Write the module, moving `emptyFor` and the cards' shaping out of `[id].astro` as `emptyBoard` and `routeCards`. `near` is, for each system `changesOf` gives the station, that system's nearest station. The endpoint's `getStaticPaths` returns every station; its body is `paneFile`. `pnpm build`, then compare `/stations/millbrae/index.html` before and after: the same.
- [ ] **Step 4:** PASS. Commit `stations: a small file for each station's pane`.

### Task 3: The pane's shell

**Files:**
- Create: `apps/web/src/stations/pane.ts`, `pane.test.ts`, `StationPane.tsx`, `StationPane.module.css`, `FindIt.tsx`, `apps/web/e2e/stations-pane.spec.ts`
- Modify: `apps/web/src/stations/List.tsx`, `apps/web/src/islands/StationSearchIsland.tsx`

**Interfaces:**
- Consumes: `Sheet` with `scrim` and `size`, `SystemTile`, `StationsList`, `paneUrl`, `PaneFile`.
- Produces:

```ts
// stations/pane.ts: pure, in the first script
export function stationFromAddress(search: string, list: StationsList): number | null;      // index into list.stations
export function addressWith(search: string, id: string | null): string;                      // "?station=millbrae", or "" with nothing left
export function plainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean;
// StationPane.tsx: the lazy chunk's default export
export default function StationPane(p: { list: StationsList; station: number; onClose(): void; onStation(index: number): void }): JSX.Element;
```

- [ ] **Step 1: Write the failing tests.**

```ts
it("reads the station from the address, and nothing from one that names none", () => {
  expect(list.stations[stationFromAddress("?station=millbrae", list)!].id).toBe("millbrae");
  expect(list.stations[stationFromAddress("?q=san&station=bart%3Ashared", list)!].id).toBe("bart:shared");
  for (const bad of ["", "?station=", "?station=millbra", "?station=bart:"]) expect(stationFromAddress(bad, list)).toBeNull();
});
it("sets and clears the station, keeping what else the address holds", () => {
  expect(addressWith("?q=san", "millbrae")).toBe("?q=san&station=millbrae");
  expect(addressWith("?q=san&station=millbrae", null)).toBe("?q=san");
  expect(addressWith("?station=millbrae", null)).toBe("");
});
it("only an unmodified primary click opens the pane", () => {
  expect(plainClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false })).toBe(true);
  for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(plainClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, [k]: true })).toBe(false);
  expect(plainClick({ button: 1, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false })).toBe(false);
});
```

```ts
test("a row opens its station from the right, over a scrim, and the address says so", async ({ page }) => {
  // 1440: click Millbrae: dialog "Millbrae" visible, 480px wide at the right edge; [data-sheet-scrim] covers the list; URL ends ?station=millbrae;
  // focus is inside the dialog; the list behind can't be tabbed to
});
test("Close, Escape, the scrim and Back each close it and give focus back to the row", async ({ page }) => { /* four times; URL has no station */ });
test("opened at its address it is open, and Close leaves /stations/", async ({ page }) => { /* goto /stations/?station=millbrae; Close: URL /stations/; Back leaves the site's page, not reopening */ });
test("an address that names no station opens nothing and is put right", async ({ page }) => { /* ?station=millbra: no dialog; URL has no station; no page error */ });
test("a modified or middle click follows the link", async ({ page, context }) => { /* Meta/Ctrl click: a new page at /stations/millbrae/; no dialog here */ });
test("at 390 it is a full-height sheet", async ({ page }) => { /* dialog fills the viewport's width; Close is 44px */ });
test("turned across 900px it stays open", async ({ page }) => { /* open at 1440, set 800 wide: dialog still visible, focus inside */ });
test("when its file can't be fetched it says so and offers the link", async ({ page }) => {
  // route /stations/pane/** to abort: dialog shows the name, "Station details need a connection the first time." and a link to the row's href; reopen with the route restored: sections show
});
test("with reduced motion it is simply there", async ({ page }) => { /* no running animations one frame after the click */ });
test.describe("without script", () => { test.use({ javaScriptEnabled: false });
  test("a row is a link to the station", async ({ page }) => { /* click Millbrae: URL /stations/millbrae/ */ }); });
```

- [ ] **Step 2:** `pnpm --filter @caltrip/web test pane` and `pnpm build:e2e && pnpm e2e stations-pane`: FAIL.
- [ ] **Step 3:** In the island: the open station is state read from the address on load and on `popstate`. Opening from a row with nothing open is `history.pushState`; opening another from the pane is `replaceState`; closing is `history.back()` when this page pushed the entry, and `replaceState` when it was opened at the address. `List` calls `onOpen(index, event)` for a `plainClick` and prevents the default. The pane's chunk is `import("../stations/StationPane")`, started on a row's `pointerenter`, `focus` or `touchstart` and awaited on click.
- [ ] **Step 4:** Build `StationPane`: `<Sheet open scrim side="auto" size="wide" height="full" title={name} onClose>`; the bar's system line is a `SystemTile` and the system's name; the name is the `h2`, with the tags under it once the file is in. Fetch `paneUrl` on open; until it answers and past 300 ms, the kit's Skeleton (`text`, two lines); on failure the one sentence and the link. `FindIt`: the two links, the coordinates, and Caltrip's map (`/map/<id>/platforms`, "<name> platforms on the live map", for Caltrain; `/map/lines/?stop=<id>`, "On the Lines map", for the rest), with an empty 16:7 place for the picture left out of the DOM until there is one.
- [ ] **Step 5:** The picked row's name moves to the pane's title (`move` from the row name's box to the title's, its length from `brake`). If it can't be made clean inside an hour, the title arrives with the pane; say which in the handoff.
- [ ] **Step 6:** Tests green. Commit `stations: a pane for any station, opened by its row`.

### Task 4: Caltrain's sections

**Files:**
- Create: `apps/web/src/stations/PaneDepartures.tsx`, `PaneDepartures.module.css`
- Modify: `StationPane.tsx`

**Interfaces:**
- Consumes: `loadOrigin` (`lib/trips.ts`), `boardAt`, `liveBoard`, `BoardRow` (`lib/board.ts`), `Row` (`islands/Row.tsx`), `PageSources` (`islands/PageSources.tsx`), `useLive`, `useNow` (`lib/live.ts`), `stationNotices` (`lib/alerts.ts`), `SCENARIO` (`lib/mode.ts`), `AlertCard`, `Button`, `PaneFile.empty`.
- Produces: `PaneDepartures({ file }: { file: PaneFile })`.

- [ ] **Step 1:** Add to the spec, failing (live views through `routeLive`, the clock through `--at` or `EVENING`, as `e2e/live.ts` gives them):

```ts
test("Millbrae shows the next three each way, from the timetable, and its board's link", async ({ page }) => {
  // headings "Northbound" and "Southbound", three rows each, every row a train number, a time and where it goes; times ascend;
  // the source line is the station board's; "Full board" links to /stations/millbrae/
});
test("511's changes show on the rows, and an alert naming the station shows above them", async ({ page }) => {
  // a station view with train 151 six minutes late and an alert at Millbrae: the row says so as the board does; one AlertCard with the alert's title
});
test("with no live service the timetable rows are there within two seconds", async ({ page }) => {});
test("Stanford has no departures and says why", async ({ page }) => { /* "No regular service"; no Northbound list */ });
test("San Francisco, the end of the line, shows one direction and says so for the other", async ({ page }) => {});
test("Plan from here and Plan to here carry the station", async ({ page }) => { /* hrefs /plan?from=millbrae and /plan?to=millbrae */ });
```

- [ ] **Step 2:** Build it. Order under the name: the two Plan links (kit Buttons as links), the station's alerts, "Departures". Rows come from `boardAt(src, id, now, 0)` split by direction, the first three of each, through `liveBoard` with `useLive<StationView>(SCENARIO ? null : id)`; a direction with none shows `file.empty`'s words. The live stream is open only while the pane is. Figures swap at once.
- [ ] **Step 3:** Under the departures, the routes: `file.routes` as rows with a LogoWell, the name and the summary, then `file.routesNote`.
- [ ] **Step 4:** Tests green. Commit `stations: a Caltrain station's departures, alerts and routes in its pane`.

### Task 5: Other systems' sections, and changing between panes

**Files:**
- Create: `apps/web/src/stations/PaneLines.tsx`, `PaneConnections.tsx`
- Modify: `StationPane.tsx`

- [ ] **Step 1:** Add to the spec, failing:

```ts
test("a BART station lists its lines and says what Caltrip lacks", async ({ page }) => {
  // open Embarcadero under BART: heading "Lines here"; each line a colour dot, its name and its ends; the sentence
  // "Caltrip has no departure times for BART yet."; no element reads "live"; no time on the pane
});
test("Connections opens the other system's station in the same pane", async ({ page }) => {
  // Millbrae: button "BART · Millbrae, change here: Red, Yellow": press: dialog title is BART's Millbrae, URL ?station=bart:millbrae-bart
});
test("Back after that closes the pane in one press", async ({ page }) => { /* URL /stations/; no dialog; focus on the row first opened */ });
test("a ferry terminal and a regional rail station each open", async ({ page }) => { /* "Caltrip has no departure times for Ferries yet." */ });
```

- [ ] **Step 2:** Build `PaneLines` (a list named "<system> lines here") and `PaneConnections`: `file.near` as buttons, each a `SystemTile`, "<system> · <name>" and "Change here: <lines>", calling `onStation`; then Caltrain's routes from Task 4 move under the same "Connections" heading. A station with neither has no section.
- [ ] **Step 3:** Tests green. Commit `stations: every other system's station in the pane, and changing between them`.

### Task 6: Find it, checked

- [ ] **Step 1:** Add to the spec, failing:

```ts
test("Find it gives two map links, the coordinates and Caltrip's own map", async ({ page }) => {
  // Millbrae: "Open in Google Maps" href begins https://www.google.com/maps/search/?api=1&query=37.59 ; "Apple Maps" href begins https://maps.apple.com/?ll=37.59 ;
  // the coordinates read as four decimals; "Millbrae platforms on the live map" → /map/millbrae/platforms; a BART station's → /map/lines/?stop=bart:…
});
test("opening a pane asks no other site for anything", async ({ page }) => { /* every request's host is this site's or the live service's */ });
```

- [ ] **Step 2:** Green. Commit `stations: how to find a station, from its pane`.

### Task 7: Photos

**Files:**
- Create: `tools/photos/{package.json,build.mjs,stations.json,README.md}`, `tools/photos/test/list.test.mjs`, `apps/web/src/stations/PanePhoto.tsx`, `apps/web/public/stations/photos/*.webp`, `apps/web/src/stations/photos.json`
- Modify: root `package.json` (`"photos"`), `apps/web/src/lib/stationPane.ts` (reads `photos.json`), `docs/facts.md`

**Interfaces:**
- `tools/photos/stations.json`, kept by hand: `{ "<station id>": { "file": "<the Commons file's title, without File:>", "alt": "<what the picture shows, a sentence>", "focus"?: [x, y] } }`.
- `pnpm photos`: for each entry, asks Commons for the picture and its `extmetadata`; refuses a licence outside the list; crops to 16:9 round `focus` (the centre by default), writes `apps/web/public/stations/photos/<system>-<slug>.webp` at 960 × 540 and the entry in `photos.json` as a `PanePhoto`. An entry already written with the same `file` and `focus` is skipped, so a run asks only for what changed.

The five chosen with the owner (each was looked at):

| station | Commons file | author | licence | year |
| --- | --- | --- | --- | --- |
| `millbrae` | Caltrain train 137 at Millbrae station January 2026 3.jpg | 4300streetcar | CC BY 4.0 | 2026 |
| `palo-alto` | Caltrain EMU at Palo Alto Station.jpg | DJTechYT | CC BY-SA 4.0 | 2026 |
| `san-jose-diridon` | San Jose Diridon station, November 2019.JPG | Pi.1415926535 | CC BY-SA 3.0 | 2019 |
| `san-francisco` | 4th and King Station.jpg | InvadingInvader | CC BY-SA 4.0 | 2022 |
| `bart:embarcadero-bart` | Southbound BART train at Embarcadero station, July 2018.jpg | Pi.1415926535 | CC BY-SA 3.0 | 2018 |

- [ ] **Step 1: Write the failing tests.**

```js
test("every chosen picture has what its credit needs", () => {
  // for each entry of photos.json: by is not empty; licence is one of "Public domain", "CC0", /^CC BY(-SA)? [234]\.[05]$/; licenceUrl begins https://creativecommons.org/ or is empty for public domain;
  // page begins https://commons.wikimedia.org/wiki/File: ; alt is at least 20 characters and doesn't begin "Photo of"; its .webp exists, is 960 × 540 and at most 140 KB
});
test("the hand list and what was written agree", () => { /* the same ids in stations.json and photos.json */ });
```

```ts
test("Millbrae's pane leads with its photo and its credit", async ({ page }) => {
  // an img with the hand-written alt, 16:9, width and height set; the credit reads "Photo: 4300streetcar · CC BY 4.0, 2026 · Wikimedia Commons · cropped";
  // the author links to the Commons page, the licence to its deed
});
test("a station without a photo has no photo block", async ({ page }) => { /* a Muni stop: no img in the dialog; the name is first */ });
test("a photo that can't be fetched leaves no broken image", async ({ page }) => { /* abort /stations/photos/**: no img in the dialog; nothing else moved by more than the block's height */ });
```

- [ ] **Step 2:** Write the tool and its README (how to add one: choose it by the rule, write its alt text, run `pnpm photos`, look at the result, commit; how to take one down: delete its entry and its file).
- [ ] **Step 3:** Put the five in the list with alt text written from the pictures, then choose one for each other Caltrain station by the rule in `docs/roadmap/stations.md` › Photos. A station with no fitting picture gets none: say which in the handoff. Run `pnpm photos` once.
- [ ] **Step 4:** Build `PanePhoto`: a `<figure>` first in the pane; `<img loading="lazy" decoding="async" width="960" height="540">`; the credit over the picture's lower left on a `surface` ground at 12px. The picture Rolls in when it has loaded; on an error the figure is removed.
- [ ] **Step 5:** `docs/facts.md` gains "Station photos": the source, the rule, the licences, the credit's form, the two calls about liveries and people, and how one is taken down on request.
- [ ] **Step 6:** Tests green. Commit `stations: a photo for a station, chosen by hand and credited`.

### Task 8: Docs, pictures, the whole check

**Files:**
- Create: `docs/handoff/station-pane.md` from the template, pictures in `docs/handoff/station-pane/`
- Modify: `docs/screens/stations.md` (The pane), `docs/kit.md` › Sheet, `CLAUDE.md` › Motion (one clause: "Scrim is the ground behind a modal surface, Rolling in and out with its Doors"), `docs/roadmap.md` (WP38's row out; "Stations: every system" out of Next, not yet cut; the map picture and other systems' departures in the pane stay there), `apps/web/scripts/qa-browser.mjs` (add `"/stations/?station=millbrae"` to `ROUTES`)

- [ ] **Step 1:** Write `docs/screens/stations.md` › The pane: what opens it, its address and Back, its sections for Caltrain and for the rest, what it says when it can't load, photos, without script. Delete `docs/roadmap/stations.md` and move what is still true into it.
- [ ] **Step 2:** Look at what the service worker does with `/stations/pane/` files and the photos offline, change nothing in `sw.js.ts`, and say it in the handoff.
- [ ] **Step 3:** `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /stations/,/stations/?station=millbrae --out docs/handoff/station-pane`. Add a BART station's pane and the phone's sheet in both themes.
- [ ] **Step 4:** Commit `docs: the station pane`. Open the PR "Stations: a pane for any station, photo first". Say in it: `CLAUDE.md` gained Scrim; `tools/photos` declares `sharp`; the owner may add `/stations/?station=millbrae` to `lighthouserc.cjs` after merging; which Caltrain stations have no photo and why.
