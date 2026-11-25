# Map M3: The New Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/map` becomes a map a rider can drag, zoom and turn, showing Caltrain with BART, VTA light rail and Muni Metro (ferries and regional rail a switch away), with Line, Area and Station as shortcuts and a train that can be picked.

**Architecture:** A new module, `apps/web/src/baymap/`, is built beside today's map and the three pages switch to it in one commit at the end. Everything that can be decided without a GPU (framings, zoom bands, the snap, which systems are on, what a station is called, the picked train) is a pure function with unit tests; one controller file wraps MapLibre and is covered by browser tests. The data helpers other pages share (`apps/web/src/map/timetable.ts`, `model.ts`, `server.ts`, `corridor.ts`, `connections.ts`, `geo.ts`, `format.ts`, `plans.ts`, `tiles.ts`, `vehicles.ts`, `data/`) stay where they are and are imported from there. Caltrain's trains come from the `vehicles` topic exactly as today; the other systems' trains are M4's.

**Tech Stack:** Astro 7, islands written for React and rendered through `preact/compat`, MapLibre GL JS 6 (ESM, lazy), pmtiles 4, the kit (`packages/ui`), Vitest, Playwright with `@axe-core/playwright`.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Views and the camera, Systems, What shows at each zoom, Stations, Picking a train, Area, Kit. Read it first, and look at the mockups in `docs/design/map-rework/shots/` (`01`, `02`, `05`, `06`, `08`): they are the look to build toward. `docs/design/map-rework/mock/index.html` is a throwaway prototype: read it for how a thing was drawn, copy nothing wholesale.

## Global Constraints

- **Rotation, never tilt:** `maxPitch: 0`, `pitchWithRotate: false`, `touchPitch` off.
- **Start values** (keep each as one named constant): zoom held to **8–15**; bands **far** under **10.6**, **middle** 10.6 to **12.5**, **near** over 12.5; the snap needs zoom **≥ 12.5** and a Caltrain station within **600 m** of the centre; phone framings start at bearing **−40°**; the camera is held inside lon **−123.1…−121.2**, lat **36.9…38.3**.
- **Systems on at first:** Caltrain, BART, VTA light rail, Muni Metro. **Off:** ferries, regional rail. Choices live in `localStorage` under `caltrip.mapSystems`, never in the address.
- **One system on → its lines take the agency's own colours; two or more → one colour per system.** It follows the switches, not what is in view.
- A shortcut is a framing only. What is drawn follows zoom alone.
- The map page's first script stays at or under **70 KB gzip** (`pnpm check` measures it); MapLibre, the style and the network drawing load lazily. LCP ≤ 2 s and CLS ≤ 0.05 as now.
- Pages stay pages: `/map`, `/map/<station>` and `/map/<station>/platforms` are static, linkable, titled, and useful without script. No client router.
- Kit rules: real elements, 44px targets, colour never alone, text 4.5:1, lines and marks 3:1 against land and water in both themes. React 18 and 19 compatible. No agency logo or wordmark anywhere.
- Motion uses the grammar (`packages/ui/src/tokens/motion.json`); figures never fade; nothing loops in this package (the picked train's pulse is the one Signal loop); every animation has a reduced-motion twin.
- Data honesty: every position says its source, as the Line sheet does today. Nothing illustrative outside scenario mode.
- Don't republish the Design System. Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **`localStorage` is blocked, full, or holds junk** (a private window; an old shape; a system id that no longer exists). The map opens with the defaults and the switches still work for the visit. Pinned in Task 4.
2. **`?train=` names a train that isn't running, or isn't a train** (`?train=9999`, `?train=<script>`). No crash, nothing pulses, and the sheet says the train isn't on the line right now with a way to clear it. Pinned in Task 8.
3. **WebGL is missing or the tiles don't load.** The SVG preview stays, with its lists and links, and a line says the map couldn't load. Pinned in Tasks 11 and 12.
4. **A rider who moves the map only by keyboard, or only with a screen reader.** Every control is reachable, the zoom buttons and shortcuts do what gestures do, and the trains list is the way to pick a train. Pinned in Tasks 10 and 12.
5. **The network file has a system with no lines** (a feed dropped it that week). Its row says so and is disabled; nothing else breaks. Pinned in Tasks 5 and 9.

## File structure

| Path | Responsibility |
| --- | --- |
| `packages/ui/src/tokens/tokens.json` | The five `system-*` colours |
| `packages/ui/src/components/{ConnectionMark,TrainMark,MarkKey,SystemRow}/` (new) | The marks and rows the map and its keys share |
| `apps/web/src/baymap/camera.ts` | Bounds, bands, framings, the snap rule |
| `apps/web/src/baymap/systems.ts` | Which systems are on; the one-system rule; storage |
| `apps/web/src/baymap/network.ts`, `server.ts` | The network as the page needs it; GeoJSON for the layers |
| `apps/web/src/baymap/style.ts` | The MapLibre style and its layer order |
| `apps/web/src/baymap/labels.ts` | What each station is called and when it is named |
| `apps/web/src/baymap/selection.ts`, `words.ts` | The picked train; trains in words |
| `apps/web/src/baymap/controller.ts` (lazy) | Everything that touches MapLibre |
| `apps/web/src/baymap/sheets.tsx`, `Preview.tsx`, `BayMap.module.css` | The Bay and Area sheets, the first-paint SVG, styles |
| `apps/web/src/baymap/station.tsx` | The Station view, whole: its own live subscription, plan and departures (M5 owns it next) |
| `apps/web/src/islands/BayMap.tsx`, `apps/web/src/baymap/BayMapPage.astro` | The island and its page |
| `apps/web/src/pages/map/network.json.ts` (new) | The network for the lazy chunk |
| `apps/web/e2e/map-chrome.spec.ts`, `map-free.spec.ts` (new) | Browser tests |
| Deleted at the end | `apps/web/src/map/{controller,tiers,collision,style,chrome,describe,motion}.ts`, `style.test.ts`, `sheets.tsx`, `LinePreview.tsx`, `MapPage.astro`, `LiveMap.module.css`, `apps/web/src/islands/LiveMap.tsx` |

---

### Task 1: System colours

**Files:**
- Modify: `packages/ui/src/tokens/tokens.json`, `packages/ui/test/tokens.test.ts`, `packages/ui/README.md` (the colour table)
- Regenerated: `packages/ui/src/tokens/tokens.css` (`pnpm tokens`; never by hand)

**Interfaces:**
- Produces: five entries in `color.tokens`, each `{ name, value: { light, dark }, usage }`, giving `--ct-color-system-bart` and so on:

| name | light | dark | usage |
| --- | --- | --- | --- |
| `system-bart` | `#1e6fd9` | `#6fa8ff` | BART's lines, marks and row when several systems are shown |
| `system-vta` | `#6d4bc3` | `#a68bf0` | VTA light rail |
| `system-muni` | `#a8650a` | `#e0a040` | Muni Metro |
| `system-ferry` | `#124e78` | `#8fc1e3` | Ferries (always dashed) |
| `system-rail` | `#2f7a52` | `#7fc79a` | Regional rail |

Caltrain uses `ink`.

- [ ] **Step 1: Write the failing test** in `tokens.test.ts`: for each of the five, in each theme, contrast against that theme's `canvas` **and** `water` is at least 3:1 (use the contrast helper the file already has).
- [ ] **Step 2: Run it and see it fail.** `pnpm --filter @caltrip/ui test -- tokens`
- [ ] **Step 3: Add the tokens and run `pnpm tokens`.** If a start value fails 3:1, darken it (light theme) or lighten it (dark theme) in steps of 4% lightness, hue kept, until it passes; write the final values into the table in the kit README.
- [ ] **Step 4: Run** `pnpm --filter @caltrip/ui check`. Expected: PASS.
- [ ] **Step 5: Commit** `kit: one colour per transit system`

---

### Task 2: The marks: ConnectionMark, TrainMark, MarkKey

**Files:**
- Create: `packages/ui/src/components/ConnectionMark/{ConnectionMark.tsx,ConnectionMark.module.css,README.md,preview.html}`, the same four for `TrainMark` and `MarkKey`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/marks.test.tsx`

**Interfaces:**
- Produces:

```ts
export type SystemKey = "caltrain" | "bart" | "vta" | "muni" | "ferry" | "rail";

/** A station's mark: white with an ink ring, and one arc round it per connecting system. */
export type ConnectionMarkProps = { systems?: SystemKey[]; express?: boolean; size?: number /* px, default 28 */; label?: string /* hidden text; omit when the name is beside it */; className?: string };
export function ConnectionMark(props: ConnectionMarkProps): JSX.Element;
/** The same drawing as SVG markup, colours given outright, so the map can turn it into an image. */
export function connectionMarkSvg(systems: SystemKey[], colors: Record<SystemKey | "surface" | "ink", string>, opts?: { express?: boolean; size?: number }): string;

/** One train mark, still, for a key. `state` is how sure its place is; `moving` adds the tail. */
export type TrainMarkState = "reported" | "ageing" | "estimated" | "timetable" | "picked";
export type TrainMarkProps = { state: TrainMarkState; system?: SystemKey /* default caltrain */; moving?: boolean; className?: string };
export function TrainMark(props: TrainMarkProps): JSX.Element;

/** A key: marks with their meaning in words. */
export type MarkKeyItem = { mark: ReactNode; label: string; detail?: string };
export type MarkKeyProps = { title: string; items: MarkKeyItem[]; className?: string };
export function MarkKey(props: MarkKeyProps): JSX.Element; // <section aria-label={title}><h3>, <dl>
```

- Drawing rules (from `docs/design/map-rework/mock/marks.html`, which is the reference): no systems, the plain mark; one, a full ring in that system's colour; `n` systems, `n` arcs with a 16° gap between them starting at 12 o'clock, in the order given; `express` makes the inner mark larger and its ring heavier. `TrainMark` states: `reported` a crisp dot; `ageing` the dot with a still halo; `estimated` a smaller dot with no hard edge, halo only; `timetable` hollow; `picked` the dot with a ring. In the kit these are still: the moving versions are the map's (M4).

- [ ] **Step 1: Write the failing tests.**

```tsx
it("draws one arc per system, in order", () => {
  const { container } = render(<ConnectionMark systems={["vta", "rail"]} label="San Jose Diridon: VTA light rail, regional rail" />);
  expect(container.querySelectorAll("[data-arc]")).toHaveLength(2);
  expect([...container.querySelectorAll("[data-arc]")].map((e) => e.getAttribute("data-arc"))).toEqual(["vta", "rail"]);
});
it("one system is a full ring, none is the plain mark", () => {
  expect(render(<ConnectionMark systems={["bart"]} />).container.querySelector("circle[data-arc=bart]")).not.toBeNull();
  expect(render(<ConnectionMark />).container.querySelectorAll("[data-arc]")).toHaveLength(0);
});
it("the markup helper draws the same arcs with the colours it is given", () => {
  const svg = connectionMarkSvg(["bart", "muni"], COLORS);
  expect(svg.match(/data-arc=/g)).toHaveLength(2);
  expect(svg).toContain(COLORS.bart);
});
it("a mark alone carries hidden text; beside a name it is decorative", () => {
  expect(render(<ConnectionMark systems={["bart"]} label="Connects to BART" />).getByText("Connects to BART")).toBeTruthy();
  expect(render(<ConnectionMark systems={["bart"]} />).container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
});
it("each train state is told apart without colour", () => {
  const shape = (s: TrainMarkState) => render(<TrainMark state={s} />).container.querySelector("[data-state]")!.outerHTML;
  expect(new Set((["reported", "ageing", "estimated", "timetable", "picked"] as const).map(shape)).size).toBe(5);
});
it("a key is a labelled list", () => {
  const { getByRole } = render(<MarkKey title="Trains" items={[{ mark: <TrainMark state="reported" />, label: "Just reported" }]} />);
  expect(getByRole("region", { name: "Trains" })).toBeTruthy();
});
```

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/ui test -- marks`
- [ ] **Step 3: Implement the three**, each with its README (first sentence is the summary) and `preview.html` (line 1: `<!-- @dsCard group="Map" height=N -->`; it mounts `window.Caltrain.<Name>`).
- [ ] **Step 4: Run** `pnpm --filter @caltrip/ui check && pnpm ds:build`. Expected: PASS; the three cards appear under `dist/ds/project/`.
- [ ] **Step 5: Commit** `kit: ConnectionMark, TrainMark and MarkKey`

---

### Task 3: SystemRow

**Files:**
- Create: `packages/ui/src/components/SystemRow/{SystemRow.tsx,SystemRow.module.css,README.md,preview.html}`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/systemrow.test.tsx`

**Interfaces:**
- Consumes: the kit's `Toggle` (`{ label, description, checked, onChange, disabled }`), `SystemKey`.
- Produces:

```ts
export type SystemRowProps = {
  system: SystemKey;
  name: string;                 // "BART"
  on: boolean;
  onChange: (on: boolean) => void;
  note?: string;                // "38 trains · estimated from BART's stop times", "No live data right now"
  disabled?: boolean;           // the network has no lines for it
  lines?: { name: string; color: string }[]; // shown as a key of line names while this is the only system on
  variant?: "row" | "chip";     // chip: the phone's row over the map
  className?: string;
};
export function SystemRow(props: SystemRowProps): JSX.Element;
```

- `row` is a swatch (a short line in the system's colour; dashed for `ferry`), the name, the note, and the `Toggle`. `chip` is a `<button aria-pressed>` at least 44px tall with the swatch and name; off, it is outlined and its name has a line through it as well as losing its fill (colour never alone).

- [ ] **Step 1: Write the failing tests**: the row's switch is labelled with the name and reports `onChange(false)` on click; a disabled row can't be switched and shows its note; `lines` render as a list of names each beside a swatch; the chip has `aria-pressed` matching `on`; the ferry swatch has `data-dashed`.
- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/ui test -- systemrow`
- [ ] **Step 3: Implement**, with README and preview.
- [ ] **Step 4: Run** `pnpm --filter @caltrip/ui check && pnpm ds:build`. Expected: PASS.
- [ ] **Step 5: Commit** `kit: SystemRow`

---

### Task 4: Camera and systems, as pure functions

**Files:**
- Create: `apps/web/src/baymap/camera.ts`, `apps/web/src/baymap/systems.ts`
- Test: `apps/web/src/baymap/camera.test.ts`, `systems.test.ts`

**Interfaces:**
- Consumes: `MapStation`, `LngLat` from `../map/model`; `distance` from `../map/geo`; `SystemId`, `SYSTEMS`, `SYSTEM_DEFAULT_ON` from `@caltrip/data/network`.
- Produces:

```ts
// camera.ts
export const BOUNDS: [LngLat, LngLat] = [[-123.1, 36.9], [-121.2, 38.3]];
export const ZOOM = { min: 8, max: 15 } as const;
export const BAND = { middle: 10.6, near: 12.5 } as const;
export const SNAP = { zoom: 12.5, metres: 600 } as const;
export const PHONE_BEARING = -40;
export const WIDE = 900; // px: at and above this the sheet sits beside the map
export type Band = "far" | "middle" | "near";
export type Shortcut = "bay" | "line" | "area" | "station";
export type Camera = { center: LngLat; zoom: number; bearing: number };
export type Viewport = { width: number; height: number; padding: { top: number; right: number; bottom: number; left: number } };
export function band(zoom: number): Band;
export function startBearing(v: Viewport): number;            // PHONE_BEARING under WIDE, else 0
/** Bay: San Francisco to San Jose Diridon. Line: San Francisco to Gilroy. Both fit their two ends inside the padded viewport. */
export function framing(shortcut: "bay" | "line", stations: MapStation[], v: Viewport): Camera;
export function areaFraming(station: MapStation, v: Viewport, bearing: number): Camera; // about 1.5 km round it; bearing kept
/** The shortcut whose framing the camera sits at (centre within 2% of the viewport, zoom within 0.15, bearing within 3°), or null. */
export function shortcutAt(c: Camera, stations: MapStation[], v: Viewport, areaOf: string | null): Shortcut | null;
/** The Caltrain station to snap to when a gesture ends here, or null. */
export function snapTarget(c: Camera, stations: MapStation[]): string | null;
export function shortcutPath(s: Shortcut, station?: string): string; // "/map/", "/map/#line", "/map/<id>/", "/map/<id>/platforms/"
export function parsePath(pathname: string, hash: string): { shortcut: Shortcut; station?: string };

// systems.ts
export const STORAGE_KEY = "caltrip.mapSystems";
export type SystemsOn = Record<SystemId, boolean>;
export function defaults(): SystemsOn;
export function load(storage: Pick<Storage, "getItem"> | undefined): SystemsOn;      // defaults on any failure
export function save(storage: Pick<Storage, "setItem"> | undefined, on: SystemsOn): void; // never throws
export function solo(on: SystemsOn): SystemId | null; // the one system that is on, or null
```

- Line is Bay's page with the Line framing: its address is `/map/#line`, so it works as a link and without script lands on the same page.

- [ ] **Step 1: Write the failing tests.**

```ts
describe("bands", () => {
  it("splits at 10.6 and 12.5", () => {
    expect([8, 10.59, 10.6, 12.5, 12.51, 15].map(band)).toEqual(["far", "far", "middle", "middle", "near", "near"]);
  });
});
describe("framings", () => {
  it("Bay holds San Francisco and Diridon but not Gilroy; Line holds Gilroy", () => {
    // project each station through the framing and test it lands inside the padded viewport, at 1440×900 and 390×844
  });
  it("phones start turned 40 degrees, desktops north-up", () => {
    expect(framing("bay", STATIONS, PHONE).bearing).toBe(-40);
    expect(framing("bay", STATIONS, DESK).bearing).toBe(0);
  });
  it("both fall in the far band", () => {
    for (const v of [PHONE, DESK]) for (const s of ["bay", "line"] as const) expect(band(framing(s, STATIONS, v).zoom)).toBe("far");
  });
  it("a shortcut is selected only at its framing", () => {
    const c = framing("bay", STATIONS, DESK);
    expect(shortcutAt(c, STATIONS, DESK, null)).toBe("bay");
    expect(shortcutAt({ ...c, zoom: c.zoom + 0.5 }, STATIONS, DESK, null)).toBeNull();
    expect(shortcutAt({ ...c, bearing: 20 }, STATIONS, DESK, null)).toBeNull();
  });
});
describe("snap", () => {
  const pa = STATIONS.find((s) => s.id === "palo-alto")!;
  it("needs zoom 12.5 and a station within 600 m", () => {
    expect(snapTarget({ center: pa.at, zoom: 12.5, bearing: 0 }, STATIONS)).toBe("palo-alto");
    expect(snapTarget({ center: pa.at, zoom: 12.4, bearing: 0 }, STATIONS)).toBeNull();
    expect(snapTarget({ center: offset(pa.at, 590), zoom: 13, bearing: 0 }, STATIONS)).toBe("palo-alto");
    expect(snapTarget({ center: offset(pa.at, 610), zoom: 13, bearing: 0 }, STATIONS)).toBeNull();
  });
  it("picks the nearer of two stations in range", () => { /* 22nd Street and San Francisco */ });
});
describe("paths", () => {
  it("round-trips", () => {
    expect(parsePath("/map/", "#line")).toEqual({ shortcut: "line" });
    expect(parsePath("/map/palo-alto/platforms/", "")).toEqual({ shortcut: "station", station: "palo-alto" });
    expect(shortcutPath("area", "millbrae")).toBe("/map/millbrae/");
  });
});
describe("systems", () => {
  it("ferries and regional rail are off at first", () => {
    expect(defaults()).toEqual({ caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false });
  });
  it("storage that throws, is missing, holds junk, or names an unknown system gives the defaults", () => {
    const throws = { getItem() { throw new Error("blocked"); } };
    for (const s of [undefined, throws, store("not json"), store("[1,2]"), store('{"bart":"yes","subway":true}')]) expect(load(s)).toEqual(defaults());
  });
  it("keeps what was saved and fills in systems added since", () => {
    expect(load(store('{"bart":false,"ferry":true}'))).toEqual({ ...defaults(), bart: false, ferry: true });
  });
  it("saving never throws", () => { expect(() => save({ setItem() { throw new Error("full"); } }, defaults())).not.toThrow(); });
  it("one system on is solo", () => {
    expect(solo({ ...allOff, bart: true })).toBe("bart");
    expect(solo(defaults())).toBeNull();
    expect(solo(allOff)).toBeNull();
  });
});
```

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/web test -- baymap`
- [ ] **Step 3: Implement both files.** A saved value counts only where it is a boolean for a known system.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: framings, zoom bands, the snap rule and system switches`

---

### Task 5: The network on the page

**Files:**
- Create: `apps/web/src/baymap/server.ts`, `apps/web/src/baymap/network.ts`, `apps/web/src/pages/map/network.json.ts`
- Test: `apps/web/src/baymap/network.test.ts`

**Interfaces:**
- Consumes: `Network`, `NetworkLine`, `SystemId` from `@caltrip/data/network`; `@caltrip/data/generated/network.json` (server side only; it never enters an island bundle).
- Produces:

```ts
// server.ts (build time)
export interface PageLine { id: string; system: SystemId; name: string; color: string; shape: LngLat[]; side: -1 | 0 | 1 }
export interface PageStation { id: string; system: SystemId; name: string; at: LngLat }
export interface PageNetwork { about: Network["about"]; lines: PageLine[]; stations: PageStation[]; interchanges: Record<string, SystemId[]>; empty: SystemId[] /* systems with no lines */ }
export function pageNetwork(): PageNetwork;             // what /map/network.json serves: no routeIds, stopIds or stop lists
export function previewLines(): { system: SystemId; d: LngLat[] }[]; // each line thinned to at most 60 points, for the SVG
export function interchanges(): Record<string, SystemId[]>;          // small: passed to the island as a prop
/** Which side of Caltrain's line another line lies on where they come within 150 m: -1, 1, or 0 if they never do. */
export function sideOf(line: LngLat[], caltrain: LngLat[]): -1 | 0 | 1;

// network.ts (client, in the lazy chunk)
export function lineFeatures(n: PageNetwork, on: SystemsOn, solo: SystemId | null): GeoJSON.FeatureCollection<GeoJSON.LineString, { id: string; system: SystemId; name: string; color: string; offset: number; solo: boolean; side: number }>;
export function stopFeatures(n: PageNetwork, on: SystemsOn): GeoJSON.FeatureCollection<GeoJSON.Point, { id: string; system: SystemId; name: string }>;
```

- `offset`: 0 when several systems are on. Solo, the system's lines sorted by id get `(i − (n − 1) / 2)` so they sit side by side. `color`: solo, the line's own; otherwise empty, and the style uses the system's token.
- `/map/network.json` is prerendered and cached by the service worker with the other map data (add its path beside `/map/timetable.json` in `apps/web/src/pages/sw.js.ts`).

- [ ] **Step 1: Write the failing tests** with a small `PageNetwork` (Caltrain, two BART lines sharing track, one VTA line, `empty: ["rail"]`):

```ts
it("leaves out systems that are off", () => {
  expect(new Set(lineFeatures(N, { ...defaults(), bart: false }, null).features.map((f) => f.properties.system))).toEqual(new Set(["caltrain", "vta"]));
});
it("several systems on: no offsets, no line colours", () => {
  for (const f of lineFeatures(N, defaults(), null).features) expect([f.properties.offset, f.properties.solo]).toEqual([0, false]);
});
it("one system on: its lines sit side by side in their own colours", () => {
  const fs = lineFeatures(N, { ...allOff, bart: true }, "bart").features;
  expect(fs.map((f) => f.properties.offset)).toEqual([-0.5, 0.5]);
  expect(fs.map((f) => f.properties.color)).toEqual(["#ff0000", "#ffe800"]);
});
it("Caltrain's stops are not in stopFeatures: they are drawn as station marks", () => {
  expect(stopFeatures(N, defaults()).features.some((f) => f.properties.system === "caltrain")).toBe(false);
});
it("sideOf: a line 60 m east of a northbound line is on its right; one 5 km away is 0", () => { /* ... */ });
it("the page network carries no feed ids", () => {
  expect(JSON.stringify(pageNetwork())).not.toMatch(/routeIds|stopIds/);
});
it("a system with no lines is listed as empty", () => { expect(pageNetworkFrom(NO_RAIL).empty).toEqual(["rail"]); });
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test -- baymap && pnpm build`. Expected: PASS; `apps/web/dist/map/network.json` exists and is under 150 KB gzip.
- [ ] **Step 5: Commit** `map: the network for the page`

---

### Task 6: The style

**Files:**
- Create: `apps/web/src/baymap/style.ts`
- Test: `apps/web/src/baymap/style.test.ts`

**Interfaces:**
- Consumes: `FONT`, the basemap layers and `palette` approach of today's `apps/web/src/map/style.ts` (copy what is reused into the new file: the old one is deleted in Task 13); `BAND`.
- Produces:

```ts
export type Theme = "light" | "dark";
export function palette(theme: Theme): Record<"canvas" | "water" | "road" | "ink" | "surface" | "bart" | "vta" | "muni" | "ferry" | "rail" | "casing", string>; // read from the kit's tokens
export const LAYER = {
  water: "water", roads: "roads",
  trafficSlot: "slot-traffic",      // empty; M6 adds its layers before this id
  corridors: "bus-corridors", corridorStops: "bus-stops",
  systemCasing: "system-casing", systemLines: "system-lines", systemNames: "system-names",
  caltrainCasing: "caltrain-casing", caltrain: "caltrain",
  systemStops: "system-stops", systemStopNames: "system-stop-names",
  stations: "stations", stationNames: "station-names",
  vehicleSlot: "slot-vehicles",     // empty; M4 adds its layers before this id
} as const;
export const ORDER: string[]; // every layer id, bottom to top, in exactly the order above
export function buildStyle(o: { theme: Theme; tiles: string; glyphs: string }): StyleSpecification;
```

- Style rules: other systems' lines 3px in their system colour (`ferry` dashed `[2, 2]`); solo lines 4px in `["get","color"]` with `line-offset` of `offset × 5` px over a 6.5px `casing`; in the near band every non-Caltrain line gets `line-offset` of `side × 4` px so it clears Caltrain's. Caltrain is `ink`, 5px, on a `surface` casing. `system-names` and line names (solo) are `symbol-placement: line` in far and middle. `system-stops` appear from `BAND.middle` and `system-stop-names` from `BAND.near`. `station-names` uses `text-variable-anchor: ["left", "right", "top", "bottom"]` and a `symbol-sort-key` from the feature's `rank`.

- [ ] **Step 1: Write the failing tests**: the style validates (`@maplibre/maplibre-gl-style-spec`'s `validateStyleMin`, as `apps/web/src/map/style.test.ts` does) in both themes; its layer ids equal `ORDER`; `slot-traffic` comes before every transit layer and after `roads`; `slot-vehicles` is last; `system-stops` has `minzoom` 10.6 and `system-stop-names` 12.5; no layer names a colour that isn't from `palette` or `["get","color"]`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: the style, with places kept for traffic and trains`

---

### Task 7: What a station is called

**Files:**
- Create: `apps/web/src/baymap/labels.ts`
- Test: `apps/web/src/baymap/labels.test.ts`

**Interfaces:**
- Consumes: `MapStation`, `SYSTEM_NAME` from `@caltrip/data/network`.
- Produces:

```ts
export const SHORT_NAME: Record<SystemId, string>; // "Caltrain", "BART", "VTA", "Muni", "Ferry", "Rail"
/** "BART", "Muni · Ferry": the systems a station connects to, for the small line under its name. */
export function connectsTo(systems: SystemId[]): string;
/** Hidden text for the mark: "Millbrae, Express stop, connects to BART". */
export function stationSaid(s: MapStation, systems: SystemId[]): string;
/** Features for the stations layer: rank 0 a place to change, 1 an Express stop, 2 the rest; `named` says whether its name shows in this band. */
export function stationFeatures(stations: MapStation[], interchanges: Record<string, SystemId[]>, b: Band): GeoJSON.FeatureCollection<GeoJSON.Point, { id: string; name: string; sub: string; rank: 0 | 1 | 2; named: boolean; icon: string /* "st-<express?>-<systems joined by ->" */ }>;
```

- A station's arcs come from `interchanges` alone: they show whether or not that system is switched on, because where a station connects is a fact about the station.

- [ ] **Step 1: Write the failing tests**: `stationFeatures` takes no switches, and Millbrae's `icon` is `"st-x-bart"` in every band; in the far band only Express stops and places to change are `named`; in middle and near all 30 are; `connectsTo(["muni","ferry"])` is `"Muni · Ferry"`; a station with no connections has `sub: ""`; `icon` for Millbrae is `"st-x-bart"` and for a plain local stop `"st--"`; `stationSaid` names the systems in full ("VTA light rail").
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: station names and connection marks by zoom`

---

### Task 8: Picking a train, and trains in words

**Files:**
- Create: `apps/web/src/baymap/selection.ts`, `apps/web/src/baymap/words.ts`
- Modify: `apps/web/src/pages/ride/[train].astro` and the Now hero (the island or page that renders the hero's train: find it from `apps/web/src/pages/index.astro`) to link to `/map/?train=<number>`
- Test: `apps/web/src/baymap/selection.test.ts`, `words.test.ts`

**Interfaces:**
- Consumes: `MapVehicle`, `SERVICE_NAME` from `../map/model`; `Corridor` from `../map/corridor`.
- Produces:

```ts
// selection.ts
/** The picked train from the address: a Caltrain number, or (from M4) "<system>:<id>". Anything else is null. */
export function readPick(search: string): string | null; // accepts /^\d{1,4}$/ and /^[a-z]{3,8}:[\w.\-]{1,64}$/
export function withPick(url: URL, id: string | null): string; // the same address with ?train set or removed
export type Picked = { kind: "none" } | { kind: "train"; train: MapVehicle } | { kind: "missing"; id: string };
export function resolvePick(id: string | null, trains: MapVehicle[]): Picked;

// words.ts
/** "at Millbrae", "between Hillsdale and Belmont", "approaching Palo Alto" (fraction over 0.85). */
export function whereIs(corridor: Corridor, v: MapVehicle): string;
/** "reported 40 seconds ago", "estimated from 511's stop times", "from the timetable". */
export function howKnown(v: MapVehicle, now: number): string;
/** "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago" */
export function trainSaid(corridor: Corridor, v: MapVehicle, now: number): string;
```

- `between: [a, a]` (the service's way of saying a train is at its first or last stop) reads "at a".

- [ ] **Step 1: Write the failing tests.**

```ts
it("reads a Caltrain number or a system id, and nothing else", () => {
  expect(readPick("?train=522")).toBe("522");
  expect(readPick("?train=bart:1234-A")).toBe("bart:1234-A");
  for (const bad of ["", "?train=", "?train=99999", "?train=<script>", "?train=522;drop", "?train=..%2F"]) expect(readPick(bad)).toBeNull();
});
it("a pick that isn't on the line is missing, not a crash", () => {
  expect(resolvePick("9999", TRAINS)).toEqual({ kind: "missing", id: "9999" });
  expect(resolvePick(null, TRAINS)).toEqual({ kind: "none" });
});
it("keeps the rest of the address", () => {
  expect(withPick(new URL("https://x/map/millbrae/?a=1#line"), "522")).toBe("/map/millbrae/?a=1&train=522#line");
  expect(withPick(new URL("https://x/map/?train=522"), null)).toBe("/map/");
});
it("says where a train is", () => {
  expect(whereIs(C, { ...T, between: ["hillsdale", "belmont"], fraction: 0.4 })).toBe("between Hillsdale and Belmont");
  expect(whereIs(C, { ...T, between: ["san-francisco", "san-francisco"], fraction: 0 })).toBe("at San Francisco");
  expect(whereIs(C, { ...T, between: ["california-ave", "palo-alto"], fraction: 0.9 })).toBe("approaching Palo Alto");
});
it("says how it is known", () => {
  expect(howKnown({ ...T, provenance: "live", asOf: iso(NOW - 40_000) }, NOW)).toBe("reported 40 seconds ago");
  expect(howKnown({ ...T, provenance: "live", estimated: "stop-times" }, NOW)).toBe("estimated from 511's stop times");
  expect(howKnown({ ...T, provenance: "schedule" }, NOW)).toBe("from the timetable");
});
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement**, and add the two links (Ride: "See the 522 on the map"; Now hero: the same words on the hero's train).
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test`. Expected: PASS.
- [ ] **Step 5: Commit** `map: a train can be picked, and said in words`

---

### Task 9: The sheet

**Files:**
- Create: `apps/web/src/baymap/sheets.tsx`, `apps/web/src/baymap/station.tsx`
- Test: `apps/web/src/baymap/sheets.test.tsx`

**Interfaces:**
- Consumes: kit `Sheet`, `SystemRow`, `MarkKey`, `TrainMark`, `ConnectionMark`, `Legend`, `TrainChip`, `Provenance`, `ConnectionCard`, `PlatformPlan`; `trainSaid`, `whereIs`, `howKnown`; `connectsTo`; `positionsNote` from `../lib/positions`; `cardsFor` from `../map/connections`; `stationPlan` and the Station sheet's body from `apps/web/src/map/sheets.tsx`, moved unchanged into `station.tsx`.
- `station.tsx` exports `StationView(p: { station: MapStation; corridor: Corridor; first: MapFirstPaint; notices: string[]; timetableUrl: string }): JSX.Element`: the schematic and its sheet as one self-contained component that fetches the timetable slice and makes its own `useLive(station.id)` and `useNow` calls, so the island only mounts it. M5 rebuilds what is inside it without touching the island.
- Produces:

```ts
export function BaySheet(p: { systems: SystemsOn; onSystem(id: SystemId, on: boolean): void; empty: SystemId[]; soloLines?: { name: string; color: string }[];
  trains: MapVehicle[]; picked: Picked; onPick(id: string | null): void; stations: MapStation[]; interchanges: Record<string, SystemId[]>;
  corridor: Corridor; now: number; source?: string | null }): JSX.Element;
export function AreaSheet(p: { station: MapStation; systems: SystemId[]; trains: MapVehicle[]; picked: Picked; onPick(id: string | null): void;
  board: MapDeparture[]; connections: Connection[]; notices: string[]; corridor: Corridor; now: number; live?: ReactNode /* M4 puts the connecting systems' departures here */ }): JSX.Element;
export function PickedCard(p: { picked: Picked; corridor: Corridor; now: number; onClose(): void }): JSX.Element | null;
```

The Bay sheet, top to bottom (the mockup `01-bay-desktop.jpg` is the layout until the Claude Design brief returns):
1. `PickedCard`, when a train is picked: service and number, where it is, next stop and expected time, delay, how its place is known, a link "Ride the 522" to `/ride/522`, and a close button ("Stop following the 522"). For `missing`: "Train 9999 isn't on the line right now" and the same close button.
2. **Systems**: one `SystemRow` per system in `SYSTEMS` order. Caltrain's note is its train count and the positions note. The other four show "Trains appear when live data is connected" until M4. A system in `empty` is disabled with "Not in this week's data".
3. **Trains now**: a visible list, one real `<button>` per Caltrain train in line order, its text `trainSaid(…)`; `aria-pressed` on the picked one.
4. **Two keys, apart (owner):** `MarkKey` "Trains" (`TrainMark` reported "Just reported", ageing "Report getting old", estimated "Estimated from stop times", timetable "From the timetable", picked "The train you picked"; plus the kit `Legend` for Local, Limited, Express) and `MarkKey` "Stations" (`ConnectionMark` plain "Stop", express "Express stop", one system "Change here: one other system", three "Change here: several").
5. **Stations**: the 30 as links to `/map/<id>/`, each with its `ConnectionMark`, the word "Express" where it is one (the word, not only the heavier mark), and `connectsTo(…)`.
6. `Provenance` and the one unofficial line, as today.

- [ ] **Step 1: Write the failing tests** (rendered to static markup, as the app's other sheet tests do):

```tsx
it("lists every train as a button that says where it is", () => { /* 3 trains → 3 buttons; first reads "Southbound Local 150, between …" */ });
it("marks the picked train's button and shows its card with a Ride link and a close button", () => { /* aria-pressed="true"; a[href="/ride/522"]; button "Stop following the 522" */ });
it("a pick that isn't running says so", () => { /* text "Train 9999 isn't on the line right now" */ });
it("ferries and regional rail are off, and a system missing from the data is disabled", () => { /* empty: ["rail"] */ });
it("the train key and the station key are two separate regions", () => { /* getAllByRole("region") names include "Trains" and "Stations" */ });
it("Express stops say Express in words", () => { /* the Palo Alto row contains the text "Express" */ });
it("with one system on, its line names are listed", () => { /* soloLines → names in the BART row */ });
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `map: the sheet: systems, trains now, two keys, stations`

---

### Task 10: The controller

**Files:**
- Create: `apps/web/src/baymap/controller.ts`, `apps/web/src/baymap/chips.ts`
- Test: `apps/web/src/baymap/chips.test.ts`

**Interfaces:**
- Consumes: `buildStyle`, `LAYER`; `lineFeatures`, `stopFeatures`; `stationFeatures`; `connectionMarkSvg`; `BOUNDS`, `ZOOM`, `band`, `snapTarget`, `areaFraming`; `WholeFileSource` from `../map/tiles`; `VehicleAnimator` from `../map/vehicles`; `brake`, `reducedMotion` from `@caltrip/ui`.
- Produces:

```ts
// controller.ts: the only file that imports maplibre-gl. Loaded with import() from the island.
export interface BayMapOptions {
  container: HTMLElement; tiles: string; tilesWhole: boolean; theme: Theme; start: Camera; viewport: Viewport;
  network: PageNetwork; stations: MapStation[]; interchanges: Record<string, SystemId[]>; systems: SystemsOn;
  onCamera(c: Camera, byUser: boolean): void;       // on every moveend
  onSnap(station: string | null): void;             // a station to settle on, or released
  onPickTrain(id: string): void; onPickStation(id: string): void;
  onError(e: Error): void;
}
export interface BayMapController {
  readonly map: import("maplibre-gl").Map;          // M4 and M6 add their layers through this
  go(c: Camera, o?: { instant?: boolean }): void;   // Glide, length from distance (brake); instant under reduced motion
  zoomBy(steps: 1 | -1): void; resetBearing(to: number): void; centerOn(at: LngLat, zoom?: number): void;
  setViewport(v: Viewport): void; setTheme(t: Theme): void; setSystems(on: SystemsOn): void;
  setTrains(trains: MapVehicle[], picked: string | null, now: number): void;
  setCorridors(station: string | null): void;       // the dashed bus corridors for one station, in the near band
  destroy(): void;
}
export function createBayMap(o: BayMapOptions): Promise<BayMapController>; // rejects when WebGL or the tiles can't be had

// chips.ts
export type ChipMode = "chip" | "dot";
/** Caltrain trains are chips, except on a phone in the far band, where only the picked train keeps its chip. */
export function chipMode(b: Band, wide: boolean, picked: boolean): ChipMode;
```

What the controller does (each is covered by a browser test in Task 12):
- Creates the map with `maxBounds: BOUNDS`, `minZoom`/`maxZoom` from `ZOOM`, `maxPitch: 0`, `pitchWithRotate: false`, `touchPitch` disabled, `dragRotate` and `touchZoomRotate` on, `keyboard` on, `attributionControl: false` (the page draws its own, as today).
- Adds the network's lines and stops as GeoJSON sources, the station marks as a symbol layer whose images are made from `connectionMarkSvg` for each `icon` in `stationFeatures` (remade on `setTheme`), and re-filters the station features when the band changes.
- `setSystems` swaps the two sources' data; the solo rule arrives through `lineFeatures`.
- Caltrain trains are DOM markers holding the kit's `TrainChip`, moved by `VehicleAnimator` as today, each a `<button>` with `trainSaid` as its label that calls `onPickTrain`; in `dot` mode the marker is a 12px dot with the same button. The picked train's marker has the Signal ring (`TrainChip`'s `signal`).
- A tap on a station mark calls `onPickStation`. Other systems' stops and lines don't respond.
- On `moveend` it calls `onCamera`; when the move was the rider's and `snapTarget` names a station, it eases to `areaFraming(station, viewport, currentBearing)` and calls `onSnap(id)`; when a snapped map leaves the snap range it calls `onSnap(null)`.
- `setCorridors(id)` fetches `/map/connections/<id>.json` and draws up to two corridors, dashed, with their stops, as today's controller does (port that code); `null` clears them.

- [ ] **Step 1: Write the failing test** for `chipMode`: wide → always `chip`; phone far → `dot` unless picked; phone middle and near → `chip`.
- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement `chips.ts` and `controller.ts`.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test && pnpm --filter @caltrip/web exec astro check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `map: the controller: free camera, layers, chips, snap`

---

### Task 11: The island, the page, the preview

**Files:**
- Create: `apps/web/src/islands/BayMap.tsx`, `apps/web/src/baymap/BayMapPage.astro`, `apps/web/src/baymap/Preview.tsx`, `apps/web/src/baymap/BayMap.module.css`
- Modify: `apps/web/src/pages/map/index.astro`, `[station]/index.astro`, `[station]/platforms.astro` (point at `BayMapPage`), `apps/web/src/pages/sw.js.ts`
- Test: `apps/web/src/baymap/preview.test.tsx`

**Interfaces:**
- Consumes: everything above; `useLive("vehicles")`, `useNow`, `ageSeconds` from `../lib/live`; `timetableFeed`, `vehiclesAt`, `withLiveVehicles`, `boardAt` from `../map/timetable`; `locate`, `LOCATE_COPY` from `../lib/places`; `firstPaint`, `mapStations`, `mapNotices`, `fixtureConnections`, `HOME_STATION` from `../map/server`; kit `Compass`, `ScaleBar`, `SegmentedControl`, `LiveDot`.
- Produces: `BayMapProps = { shortcut: "bay" | "area" | "station"; stationId?: string; tiles: string; tilesWhole: boolean; stations: MapStation[]; interchanges: Record<string, SystemId[]>; preview: ReturnType<typeof previewLines>; empty: SystemId[]; first: MapFirstPaint; notices: Record<string, string[]>; connections: Record<string, Connection[]>; home: string; timetableUrl: string; networkUrl: string; liveAgeSeconds?: number }` and `mapTitle(shortcut, name?)` as today.

What the island does:
- **First paint:** `Preview` (the SVG: every on-by-default system's lines from `preview`, Caltrain on top, the 30 stations, scenario trains) with the sheet, server-rendered. Read how `apps/web/src/map/LinePreview.tsx` matches the map's framing at both sizes and keep that approach for the Bay framing, so the lines are where the map puts them when it fades in.
- **After hydration:** reads the systems from storage and the pick from the address; fetches `timetableUrl`; imports the controller and `networkUrl`; on success fades the map in over the preview. On failure (no WebGL, tiles unreachable, the import rejected) the preview stays and a line under the title says "The map couldn't load here. The lists below have everything it shows."
- **The root element** carries `data-band`, `data-shortcut` (`bay`, `line`, `area`, `station` or empty), `data-zoom` (one decimal), `data-bearing` (whole degrees), `data-snapped` (a station id or empty), updated on every `onCamera`. Styles and browser tests read these.
- **Controls:** the top bar (back link "Caltrip home", title, `LiveDot`); a column with `Compass` (its `onReset` returns to `startBearing`), a locate button ("Show where I am"; uses `locate()`, centres at zoom 13, stores nothing, and on refusal shows `LOCATE_COPY`'s words), and two real buttons "Zoom in" and "Zoom out" in a `<nav aria-label="Map zoom">`; `ScaleBar`; attribution; the shortcut control at the bottom, a `SegmentedControl` of links (Bay `/map/`, Line `/map/#line`, Area `/map/<station>/`, Station `/map/<station>/platforms/`, the station being the snapped one, else the nearest to the centre). A plain click moves the camera in place and sets the address with `history.replaceState`; a modified click or no script follows the link.
- **On a phone** the row of system `SystemRow` chips sits over the map above the sheet.
- **The map region** is focusable, labelled "Map of Bay Area rail lines. Arrow keys move it, plus and minus zoom, shift with left and right turn it. Every train and station is also in the list after the map."
- **Snap:** `onSnap(id)` makes the sheet that station's `AreaSheet`, sets the address to `/map/<id>/` (keeping `?train`) and the title, and draws that station's bus corridors (`setCorridors(id)`); `onSnap(null)` returns to the Bay sheet and `/map/` and clears them (`setCorridors(null)`).
- **A tap on a Caltrain station** (`onPickStation(id)`) moves the camera to that station's Area framing, which snaps as above. Opening `/map/<id>/` directly starts there.
- **Station shortcut** mounts `StationView`: the schematic with no basemap, exactly as today's Station tier.

- [ ] **Step 1: Write the failing test** for `Preview`: given the preview lines and stations it renders one `<path>` per line of an on-by-default system and none for ferry or rail, Caltrain's path last, 30 station marks, and a `<title>` naming what it is; with `trains` it renders one mark each.
- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement the four files and switch the three pages.**
- [ ] **Step 4: Run** `pnpm build && pnpm check`. Expected: PASS, and `script-size` reports the map pages at or under 70 KB. If over, move more into the lazy chunk (the sheet's keys and station list are the first candidates: they are server-rendered and need no script until a switch is pressed).
- [ ] **Step 5: Commit** `map: the new map page`

---

### Task 12: Browser tests

**Files:**
- Modify: `apps/web/e2e/map-chrome.spec.ts`, `.github/workflows/ci.yml` (the `e2e` job's build step only)
- Create: `apps/web/e2e/map-free.spec.ts`, `apps/web/e2e/live.ts`

**Interfaces:**
- Produces, for this package's tests and for M4, M5 and M6's:
  - The `e2e` job builds with `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test`. `PUBLIC_E2E` does one thing: the island sets `window.__caltripMap` to the controller's MapLibre map. `live.test` is not a real host; Playwright answers for it. Neither variable is ever set by `deploy.yml`.
  - `apps/web/e2e/live.ts`: `export async function routeLive(page: Page, views?: Record<string /* "vehicles", "station/palo-alto", "network", … */, unknown>): Promise<void>` answers `http://live.test/now/<topic>` with the view and `http://live.test/sse/<topic>` with one snapshot event and an open stream, and everything else on that host with 503. Called with no views, the app falls back to the timetable, as it does with no live service. A built site ignores replays, so a view used here has `source: "511"` and `provenance: "live"`; it is test data and is never served.
  - `export const EVENING: Date`: a weekday at 5:57 PM Pacific inside the committed timetable's dates (read `packages/data/generated/caltrain.json`'s feed range and pick one). Every test that needs trains calls `page.clock.install({ time: EVENING })` before `goto`, so a run at night still has trains on the line.
  - The config's default is `reducedMotion: "reduce"`. A test about motion says `test.use({ reducedMotion: "no-preference" })`.

- [ ] **Step 0: Write `live.ts`, set the two variables in the `e2e` job, and call `routeLive(page)` in the existing spec's `open`.** Run `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build && pnpm --filter @caltrip/web e2e`. Expected: the existing tests still pass.
- [ ] **Step 1: Extend the no-overlap test.** Controls are now: back, title, compass, locate, zoom (the nav and both buttons), scale, attribution, note, shortcuts, the system chips (phone), sheet. At 1440×900 and 390×844, on `/map/`, `/map/palo-alto/` and `/map/palo-alto/platforms/`, at each sheet height, **and after each of**: turning the map 60°, zooming in until it snaps, switching BART off, picking the first train. Nothing covers a control and no two overlap.
- [ ] **Step 2: Write `map-free.spec.ts`** (each reads the root's `data-*`):

```ts
test("dragging pans and deselects the shortcut", …);          // data-shortcut "bay" → "" and the centre moved
test("the wheel and the zoom buttons zoom; zoom stays within 8 and 15", …);
test("the map turns but never tilts", …);                      // ctrl-drag: data-bearing changes; window.__caltripMap.getPitch() === 0 and getMaxPitch() === 0
test("the compass returns to the starting bearing", …);       // 0 on desktop, -40 on the phone
test("arrow keys move the focused map; plus zooms", …);
test("zooming in on Palo Alto snaps to it", …);               // data-snapped "palo-alto", URL /map/palo-alto/, the sheet's heading "Palo Alto", document.title
test("zooming back out releases the snap", …);                // URL /map/
test("Line frames Gilroy; Bay does not", …);                  // click the Line shortcut: URL /map/#line, Gilroy's mark is inside the viewport
test("ferries are off at first; switching them on draws them and survives a reload", …);
test("with only BART on, its line names are listed and its lines take their own colours", …);
test("picking a train from the list marks it, shows its card and puts it in the address", …);
test("opening /map/?train=<first train> shows that train picked; closing clears the address", …);
test("/map/?train=9999 says the train isn't on the line", …);
test("without WebGL the preview and lists stay, with a line saying why", …); // launch a context with --disable-gpu and webgl disabled, or stub HTMLCanvasElement.prototype.getContext to return null before load
test("locate asks only on a tap", …);                          // no geolocation permission request before the click
test("without script, the shortcuts are links and the lists are there", …); // javaScriptEnabled: false
```

- [ ] **Step 3: Run** `pnpm --filter @caltrip/web e2e`. Expected: PASS at both sizes.
- [ ] **Step 4: Accessibility.** With `@axe-core/playwright` (WCAG 2.2 A and AA), no violations on the three pages at 390×844 and 1440×900 in light and dark; `document.fonts` reports Archivo loaded. Save the eight screenshots for the PR.
- [ ] **Step 5: Commit** `map: browser tests for the free map`

---

### Task 13: Retire the old map, docs, verify

**Files:**
- Delete: the files listed under "Deleted at the end" in File structure; prune `apps/web/src/map/map.test.ts` of tests for deleted code (keep the timetable, geo, corridor and connections tests)
- Modify: `docs/map.md` (rewrite to the new map), `docs/README.md` where it lists the tiers, `apps/web/README.md`
- Create: `docs/handoff/new-map.md`

- [ ] **Step 1: Delete, then run** `pnpm build && pnpm check && pnpm ds:build`. Expected: PASS. `git grep -n "map/controller\|map/tiers\|LiveMap"` returns nothing.
- [ ] **Step 2: Read #162 and #165.** Where one describes map chrome this replaced, say in the PR that it closes it and why; where it doesn't, leave it.
- [ ] **Step 3: Write the docs and the handoff.** The handoff says what is illustrative (scenario mode only), that the other systems' trains and the Area sheet's live departures are M4's, and records the final values of every *start* constant.
- [ ] **Step 4: Check the PR's Pages preview** on a phone-sized window and a desktop one: drag, pinch or wheel, turn with two fingers or ctrl-drag, snap to a station, switch a system, pick a train.
- [ ] **Step 5: Commit** `map: retire the old controller; docs and handoff`

## Self-check before the PR

- Every *start* value is one named constant in `camera.ts`.
- `grep -rn "pitch" apps/web/src/baymap` shows only the three settings that switch tilt off.
- Lighthouse on `/map/` holds LCP ≤ 2 s and CLS ≤ 0.05.
- The kit READMEs and previews for the four new components are in the PR, in their own commits, and the Design System was not republished.
