# Plan: the Lines run, five stages on one branch

Read on `4b9d0f6` (`main` plus the run's ops commits). Nothing was changed, created or committed.

## Before stage 1: an unmet prerequisite, and what holds for every stage

- **Install is not done and may be refused.** `node_modules` is absent (`ls: node_modules: No such file or directory`). In this planning session `node --version` answered `v24.23.0`, but `pnpm --version` and `go version` were each refused with `This command requires approval`. Nobody can approve a prompt in this run, so installs and file writes may be refused for a writer too.
- **Every writer's first two acts**, before anything else: (1) if `node_modules/.modules.yaml` is missing, run `pnpm install --frozen-lockfile` as its own call (never chained) and check its exit status; (2) make one small real change in its own paths. If either is refused, return `blocked` at once with the refusal's own words; do not retry in another shape. In stages 1 and 4 both writers do this on their own: neither waits for the other's install (a frozen install over a finished one is a no-op; if it fails because the other is mid-install, run it once more).
- Run version probes and anything that may need approval one per call. "Unsupported engine" from pnpm is expected (Node 24.23 against 26) and is not a failure.
- **Not built, as the task words it:** WP29 except its item 1 (the Chip; #241, #239, #243 left alone); WP27 (the sheet on `main` is used as it is, nothing of a dragged sheet); WP25 (a picked station opens board 2's card in the pane, in the sheet under 900px). No push, PR or issue comment by anyone. One commit per milestone, each package's commits in its brief's order.
- **Handoff files and their pictures are stage 5's.** A stage's "docs" milestone edits `docs/map.md`, `docs/data.md` or `docs/kit.md` only. Pictures taken to look at go to `apps/web/qa-output/` (ignored) or outside the checkout.
- **Script budget** (cap 70 KB = 71,680 B; `/map/` is 68.3 KB): stage 2 may add at most 500 B to `/map/`, an Area and a Station page; stage 3 at most 500 B to `/map/`; stage 4 at most 300 B to any other map page. Each single-writer stage reports `node apps/web/scripts/script-size.mjs apps/web/dist --json` figures for `/map/`, `/map/palo-alto/`, `/map/palo-alto/platforms/` and `/map/lines/` before and after (stage 2 takes the baseline from a build made before its first edit).
- `apps/web`'s `pnpm check` also runs `scripts/motion-css.mjs`, `honest.mjs` and `once.mjs` on `dist/`: every new animation needs its reduced-motion twin or the gate is red.

## Stage 1: the kit's Chip and TrainMark `color` (A), the layout and the drawing (B)

**Goal.** A: the one kit control stages 3 and 4 press, and a line's own colour on the kit's train mark. B: the hand-kept layout with its check, and the diagram drawn from it at three sizes, server-renderable, with no page yet.

### Part A (Claude): files

`packages/ui/src/components/Chip/{Chip.tsx,Chip.module.css,README.md,preview.html}` (new), `packages/ui/src/index.ts`, `packages/ui/test/chip.test.tsx` (new), `packages/ui/src/components/TrainMark/{TrainMark.tsx,TrainMark.module.css,README.md,preview.html}`, `packages/ui/test/marks.test.tsx`, `docs/kit.md`.

**Chip, fixed for stages 3 and 4:**

```ts
export type ChipProps = {
  label: string;
  /** Accessible name where it is longer than the label; a count is appended ("Green line, 3"). */
  name?: string;
  /** A line's own colour: a 14px dot leads the chip. None for a filter. */
  color?: string;
  count?: number | string;
  /** Given: a toggle with aria-pressed. Left out: a plain action chip, no aria-pressed. */
  pressed?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  className?: string;
};
```

- A real `<button type="button">`, 36px tall in a 44px hit area (`::after`, inset −5px −1px as `source/pass4.css` › `.mp4-chip`), `radius-pill`, 14/20 700, count in the mono face, focus 3px `link` ring 2px off, hover `surface-2` with an `ink-3` border, Roll (180 ms) on ground and words with a reduced-motion twin.
- **Board 27 wins over WP29's "turned over"** (`source/lines.css` › `.ln-chip2`, `.ln-check`): pressed is `surface` ground, ink border (1px plus an inset 1px), the dot filled with `color` and cased 1.5px in ink, and a 14px check (`M3 8.5l3.2 3L13 4.5`); unpressed is a dashed border, `ink-2` words, a hollow dot ringed in `ink-3`. No word ever sits on a line's colour.
- **Reading chosen:** `pressed` is optional. The canvas's strip and station card (boards 1, 2, 26; `source/Strip.dc.html`, `StationCard.dc.html`) use chips that choose a line and are not toggles: no `aria-pressed`, solid `border`, dot filled. WP29's "a real button with `aria-pressed`" holds whenever `pressed` is given. Disabled: dashed, `surface-2` ground, `ink-3` words, dot at 0.45, not pressable.
- Do not name a class `chipName`: `e2e/map-modes.spec.ts` uses that literal for the kit's SystemRow.

**TrainMark:** `color?: string` sets `--ct-tmk` inline, over the system class's token, in all five states; without it nothing changes.

**Commits.** (1) `kit: the Chip` with README, preview (every state of board 36 and board 27's pressed and unpressed, both themes), tests, `docs/kit.md` › Chip under Navigation and controls. (2) `kit: TrainMark takes a line's own colour` with README, preview row, test, `docs/kit.md` › TrainMark.

**Tests.** Chip: `aria-pressed` both ways and absent without `pressed`; the name with and without a count; no dot without a colour; disabled is not pressable; the check only when pressed; no transition under reduced motion. TrainMark: `color` reaches every state's parts. Run `pnpm --filter @caltrip/ui exec vitest run` and `pnpm --filter @caltrip/ui exec tsc --noEmit`. Not `pnpm --filter @caltrip/ui check` (it rewrites `tokens.css`), not `pnpm ds:build`.

### Part B (Neon): files

- `packages/data/diagram/{layout.json,index.ts,check.mjs,check.d.mts}` (new), `packages/data/package.json` (the `"./diagram": "./diagram/index.ts"` export only), `packages/data/test/diagram.test.ts` (new: the package's vitest and tsc read only `test/` and `src/`, so the loader's tests sit there and no config changes).
- `tools/map/check-assets.mjs`, `tools/map/README.md`.
- `apps/web/src/baymap/lines/{model.ts,server.ts,names.ts,lineName.ts,Diagram.tsx,Diagram.module.css}` and their `*.test.ts(x)` (new).
- `docs/design/lines-view/import-layout.mjs` (the one-off import, in no build), `docs/data.md` › Diagram.

**No file is in both parts:** A is `packages/ui/**` and `docs/kit.md`; B touches neither. Commit by naming paths.

### The interface stage 1 fixes (B builds it; stages 2 to 4 read it)

**The layout file** (`packages/data/diagram/layout.json`, typed in `index.ts`; fields may be added later, none renamed):

```ts
export type Cell = [col: number, row: number];          // a point of the 170 × 180 grid; x = col × cell
export type NameSide = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
export interface Layout {
  version: 1;
  grid: { cols: number; rows: number };                 // 170, 180
  /** Every station a line stops at, by the network file's id (285 this week). */
  stations: Record<string, { at: Cell; name: NameSide }>;
  /** Stations left out, each with its reason: exactly those no line stops at (12 Muni stops). */
  omitted: Record<string, string>;
  /** One mark across systems (under 250 m); `name` is the member whose name is written, once. */
  joins: { stations: string[]; name: string }[];
  /** Two marks and a hollow link (further apart). */
  ties: { stations: [string, string]; via?: Cell[] }[];
  /** Each line by the network file's id: every stop id in the network file's order, with bend cells between. */
  lines: Record<string, { path: (string | Cell)[]; labels?: Cell[] }>;
  /** A run several lines share: all of `lines` run all of `path`; `lines` is their order across it, left to right looking along `path`. */
  bundles: { path: Cell[]; lines: string[]; label?: Cell }[];
  /** The Bay: closed rings of cells. */
  water: Cell[][];
}
export const layout: Layout;                              // the committed file
export { checkLayout } from "./check.mjs";               // (layout, network: Network) => string[], one message per fault
```

`check.mjs` is plain ESM with `check.d.mts`, so `tools/map/check-assets.mjs` imports the same rules by relative path with no TypeScript step, and pushes each message into its `problems`. It works out the systems to change to from the network file alone, by the rule of `baymap/server.ts` › `changesOf`; a test of B's in `apps/web` holds the two equal over the committed file.

**The model and the drawing** (`apps/web/src/baymap/lines/`):

```ts
// model.ts: pure, no data of its own; never imports the layout
export const CELL = 8;                                    // user units per cell: the Lines size is 1:1
export const SIZES = ["network", "lines", "stops"] as const;
export type DiagramSize = (typeof SIZES)[number];
export const SCALE: Record<DiagramSize, number>;          // 0.5, 1, 2 → 680×720, 1360×1440, 2720×2880
export interface DiagramStation { id: string; system: SystemId; name: string; rank: StationRank; x: number; y: number; side: NameSide; lines: string[]; change: SystemId[]; join?: number; tie?: number }
export interface DiagramLine { id: string; system: SystemId; name: string; color: string; points: [number, number][]; stops: { station: number; s: number }[]; length: number }
export interface DiagramModel { width: number; height: number; stations: DiagramStation[]; lines: DiagramLine[]; joins: number[][]; ties: { stations: [number, number]; via: [number, number][] }[]; bundles: { points: [number, number][]; lines: string[] }[]; water: [number, number][][]; omitted: string[] }
export function buildDiagram(layout: Layout, n: PageNetwork): DiagramModel;   // serialisable
export function defaultDrawn(m: DiagramModel): Set<string>;                    // the lines of SYSTEM_DEFAULT_ON systems
/** A point `s` user units along a line, on its own lane for what is drawn; on its trunk at `network` where there is one. */
export function pointAt(m: DiagramModel, line: string, s: number, o: { drawn: ReadonlySet<string>; size: DiagramSize }): { x: number; y: number; angle: number } | null;
export function stationXY(m: DiagramModel, id: string): { x: number; y: number } | null;

// server.ts: server-only, the one importer of @caltrip/data/diagram
export function diagramModel(): DiagramModel;             // memo of buildDiagram(layout, pageNetwork())

// Diagram.tsx
export type DiagramProps = {
  model: DiagramModel;
  /** Line ids drawn. Default defaultDrawn(model): the usual four systems. */
  drawn?: ReadonlySet<string>;
  /** Default "lines". */
  size?: DiagramSize;
  /** Drawn over the svg in the same box: stage 4's trains layer. */
  children?: ReactNode;
  className?: string;
};
export function Diagram(p: DiagramProps): JSX.Element;
```

- **Markup contract** (tests, styles and later stages select by it): root `<div data-diagram data-size="…" data-solo="<system>"?>` holding one `<svg viewBox="0 0 1360 1440" role="img" aria-label="Diagram of Bay Area rail lines and ferries">` and then `children`. CSS sizes the root by `data-size`; text and mark sizes are set per size in CSS (board 29's table), so nothing is drawn three times. Inside: `[data-water]`; line runs `path[data-line][data-system]`, with `data-in-trunk` on runs a trunk replaces at `network`; `[data-trunk="<system>"]`; `[data-line-name="<line id>"]`; `[data-end="<line id>"]`; marks `[data-station="<id>"][data-system]` (a join: `data-join="<id> <id>"`; a tick: `data-tick`); names `[data-name-of="<id>"][data-from="network|lines|stops"]`; ties `[data-tie]`; counts `[data-count]`. A Caltrain stop is `<a href={shortcutPath("area", id)} data-station>` with a 44px target at every size.
- **Everything follows `drawn`** in the one renderer: a line not in it has no stroke, name or end chip, a station only it serves has no mark, a join left with one system is that system's stop, a trunk names only the lines drawn, and lanes close up. `data-solo` is set when every drawn line is one system's, and then `network` draws its lines apart. Stage 2 passes the lines of the systems that are on; stage 3 passes WP32's state; nothing else changes.
- `lineName.ts` holds the words on the picture ("BART Blue", "VTA Blue", "Muni N", end chips). Stage 3 makes it read `baymap/lineLabel.ts`.

**B's commits (WP30 milestones 1 to 3).** (1) The shape, loader, `check.mjs`, the check wired into `check-assets.mjs`, `import-layout.mjs` and its untuned output (cells from the 269 `data-id` marks of `source/Skeleton.dc.html` with `data-col`, `data-row`, `data-cells`; bundle order from its 88 `data-line` path pieces; the rest from `draft/six-systems.json`), tests, `tools/map/README.md`, `docs/data.md` › Diagram. (2) The layout tuned by hand to the skeleton and the notes' section 2. (3) `model.ts`, `Diagram.tsx` and its styles at three sizes in both themes, `names.ts`, tests.

**B's tests.** `packages/data/test/diagram.test.ts`: the committed layout passes; taking a station out, and adding one the network file lacks, each fail naming the id; eight directions; no shared cell; no stroke through a station it doesn't stop at; stops in the network file's order; a join or tie only where each side's change list names the other's system and each is the other's nearest; `omitted` is exactly the stations on no line. `apps/web/src/baymap/lines/*.test.ts(x)`: Caltrain one straight run of 30 stops, San Francisco first; every station the Bay pane's list gives a "Change for" is a join or a tie; no two name boxes overlap and none crosses a stroke at each size (`names.ts`, boxes estimated from length); with each system alone no line is drawn on another; `pointAt` on a bend, in a bundle, with a neighbour not drawn, and at `network` on a trunk; no word on a line's colour. Run `pnpm --filter @caltrip/data exec vitest run`, `pnpm --filter @caltrip/data exec tsc --noEmit`, `node tools/map/check-assets.mjs`, `pnpm --filter @caltrip/map-tools test`, `pnpm --filter @caltrip/web exec vitest run src/baymap/lines`. `astro check` writes `.astro/`, so the gate is the first full type check of `apps/web`: keep types explicit.

**Looking at it without a build.** B renders `Diagram` to a standalone HTML file (the component's markup, its stylesheet and `packages/ui/src/tokens/tokens.css`, both themes) from a helper of its own under `lines/`, and screenshots it with Playwright into `apps/web/qa-output/lines/`.

**Hands on.** `Chip`, `TrainMark color`; `@caltrip/data/diagram`; `diagramModel()`, `Diagram`, `pointAt`, `stationXY`, the markup contract.

**Risks and readings.** The tuning is most of the work and cannot be finished by rule; what still reads badly is listed for the handoff, starting from the skeleton's eight places. The canvas's three owner questions are built as drawn (the feed's names as listed, twelve Muni stops omitted with their reason, the uneven top of the spine). LOOM is not run. The skeleton's line paths are pixels already offset, so the importer snaps them to cells and reads the order from the offsets; where that is ambiguous the draft's `lines` order decides.

## Stage 2: WP30 (#268), the view

**Goal.** `/map/lines/` as the fourth shortcut: the diagram in the page's HTML, scrolling, three sizes by the zoom buttons, the system switches, and the link from Bay. Works without script.

**The shape chosen, and why.** A Station page (core plus one mode) is already about 63 to 65 KB, so the Lines page's first script has room for a few KB only. So the drawing is **not** in the island's tree: `BayMapPage.astro` renders `<Diagram model={diagramModel()} />` as the default slot of the new entry, Astro hands it to the island as static `children`, and the Lines mode's first-script part is only the region, the size and the two zoom buttons. A lazy part fetches the model as JSON and redraws when what is drawn differs. The layout and the drawing code are in no first script.

**Files.**
- `baymap/camera.ts`: `Shortcut` gains `"lines"`; `shortcutPath("lines")` is `/map/lines/`; `parsePath` reads it before the station pattern. `camera.test.ts`: no station's id is `lines`.
- `baymap/modes.ts`: `LinesMode = { LinesView }`, `Modes.lines`, a loader for `./lines/lines`, `MODES` of four.
- `baymap/lines/lines.tsx` (new; chunk `lines.*.js`): `LinesView` and `export const lines`. `baymap/lines/live.tsx` (new, imported with `import()` from `lines.tsx` after hydration): fetches `diagramUrl`, renders `<Diagram model drawn size>` in place of the static children. `baymap/lines/lines.module.css`.
- `islands/BayMapLines.tsx` (new): the core with `modes={{ lines }}`, passing `children` through.
- `islands/BayMap.tsx`, as few lines as it takes: `shortcut` and `mode` gain `"lines"`; `mapTitle` ("Lines · Live map · Caltrip"); `order` becomes Bay, Lines, Area, Station; `goTo("lines")` sets the mode, the address (`?train` kept) and the title; the render branch for `LinesView`; the pane and its button show in Lines too (the Bay's pane, or `ModeMissing` until the Bay mode arrives, with a `ct-nojs-only` line linking `/map/` and `/timetable`); `diagramUrl`. MapLibre's effect already waits while `mode !== "map"`, so the controller is fetched when a rider first leaves Lines. The Compass, "Show where I am", the scale and the attribution already show only in map mode. Everything Lines-only (its zoom column, size state, the size's polite line) lives in `lines.tsx`, not the core.
- `baymap/BayMapPage.astro`: the `lines` branch and the slot (not in the brief's list; it is the one page shell every map page uses). `pages/map/lines.astro` (new). `pages/map/diagram.json.ts` (new, beside `network.json.ts`): `diagramModel()`.
- `baymap/BayMap.module.css`: the shortcuts at 320 × 44 (four of 80; 35px either side at 390).
- `baymap/bay.tsx`: the link "Every line, stop by stop" under "Caltrain trains now".
- `apps/web/scripts/qa-browser.mjs`: `/map/lines/` in `ROUTES`. `e2e/map-lines.spec.ts` (new); the cases in `e2e/map-shortcuts.spec.ts` (264 becomes 320, three becomes four) and `e2e/map-modes.spec.ts` (`MODE_CHUNK` and the count gain `lines`; `/map/lines/` holds the lines mode and no other). `docs/map.md`.

**Behaviour to build.**
- The region: `role="region"`, `tabindex="0"`, named "Diagram of Bay Area rail lines and ferries. It scrolls. Every line is also listed after it, stop by stop."; `overflow: auto`, `overscroll-behavior: contain`, scroll padding 72px top and right, 88px bottom; arrow keys scroll it natively, `+` and `-` step the size. After hydration it is scrolled so San Francisco (`stationXY`) is at the top.
- Size: "Zoom in" and "Zoom out" step network, lines, stops, keeping the region's middle; the mode sets `data-size` on `[data-diagram]` (static or live) and passes `size` to the live drawing. A Glide of `--ct-dur-stop`, names Arrive after and Depart before; at once under reduced motion. At an end the button is `aria-disabled` with the reason in words ("This is the whole network. There is no smaller size."; for the other end "This is every stop. There is no larger size.", a (call)). A polite line says "Lines, size 2 of 3."
- Systems: `drawn` is every line of a system that is on (`systems.ts`), read after hydration; the server draws the usual four.
- A Caltrain stop's link is in the tab order without script and `tabindex="-1"` once script runs (the brief's call).

**Commits.** (4) the view; (5) browser tests and `docs/map.md` (Pages and shortcuts: 63 pages, four shortcuts, the control's new measure; a section Lines; Performance budget).

**Checks.** `pnpm build && pnpm check`; unit tests; then `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build` and `E2E_PORT=4401 pnpm --filter @caltrip/web e2e` for `map-lines`, `map-shortcuts`, `map-modes`, `script-size`; `pnpm qa:browser --routes /map/lines/ --no-js`. `map-lines.spec.ts` at 1440×900 and 390×844 in both themes: no tile request and no attribution line; the four shortcuts go where they say and mark the one shown; zoom steps and the end buttons' words; BART off leaves Millbrae a Caltrain stop; a Caltrain stop opens its Area; the region scrolls by keyboard; axe at each size; no `_astro/*.js` holds a station id (the layout is in no bundle).

**Hands on.** `Shortcut` with `"lines"`, `/map/lines/`, `/map/diagram.json`, `LinesViewProps` (`children`, `diagramUrl`, `systems`, `reduced`, `wide`), `lines/live.tsx` as the lazy part stages 3 and 4 extend, the region's `[data-lines-region]`.

**Risks.** The 500 B on `/map/`: if the core's share goes over, move more into `lines.tsx`. If loading the controller on leaving Lines takes more than the brief's day, load it as the other pages do and give the figure. Before the lazy part arrives a rider with other switches sees the usual four for a moment. `sw.js.ts` is left alone (map pages are not kept offline); say so in the handoff.

## Stage 3: WP32 (#270), a switch for every line

**Goal.** Lines switch singly, in step with their system's switch, on both pictures; On the map moves to the top of the Bay pane.

**The state, fixed for stage 4** (`baymap/systems.ts`):

```ts
export const LINES_KEY = "caltrip.mapLines";              // a JSON array of the line ids switched off
export type LineRef = { id: string; system: SystemId };
export type Drawn = { systems: SystemsOn; off: ReadonlySet<string> };
export type Switched = { kind: "system"; id: SystemId; on: boolean } | { kind: "line"; id: string; on: boolean } | { kind: "usual" };
export function loadLines(storage, known: readonly LineRef[], systems: SystemsOn): Set<string>;
export function saveLines(storage, off: ReadonlySet<string>): void;
export function switched(was: Drawn, e: Switched, lines: readonly LineRef[]): Drawn;   // the one rule
export function drawnLines(d: Drawn, lines: readonly LineRef[]): Set<string>;         // what Diagram and the trains' layer take as `drawn`
export function isUsual(on: SystemsOn, off?: ReadonlySet<string>): boolean;           // the usual four and no line off
```

Normal form: `off` holds only lines of systems that are on and never all of one system's. A system switched on clears its entries; its last line off switches it off and clears them; a line on while its system is off switches the system on with every other line of it off; `usual` is the defaults with `off` empty. Unknown ids are dropped on load; blocked, full or odd storage gives every line on. `systemsLabel` still counts systems.

**Files and why.**
- `systems.ts` and its test (the rule from every starting state; storage).
- `baymap/lineLabel.ts` (new, since WP31 is not on the branch), as WP26's brief worded it: `lineLabel(line)` ("Green", "Blue" for VTA's "Blue Line", "N", "ACE", "Capitol Corridor", "Larkspur", "Water Shuttle": board 27's twelve) and `lineSaid(line)`, the full name with its system's word ("BART Green line", "Muni N"). Its test runs over the committed network file: labels unique within a system. `lines/lineName.ts` now reads it.
- `baymap/server.ts` › `systemLines` gains each line's `id` (not in the brief's list; the chips and the stored ids need it before `/map/network.json` loads, and it adds HTML, not script).
- Kit, its own commit: `SystemCard` gains `chips?: ReactNode`, with README, preview, `packages/ui/test/systemcard.test.tsx`, `docs/kit.md`. **Reading chosen:** the chips sit in the card's box under the head and switch (board 27; board 29's order "open, switch, then its line chips") while the card is pinned open (the brief's "whenever the card is open"), and the key then leaves out its own Lines list; a peek and the no-script plain key keep the list.
- `pane/LineChips.tsx` (new), loaded with `import()` when a card is first pinned, with the kit Chip and `lineLabel`, so none of it is in `/map/`'s first script; `e2e/map-modes.spec.ts` pins that side with a literal of its own. A `role="group"` named "BART lines on the map"; each chip `label={lineLabel}`, `name` "BART Green line, shown" or "…, hidden", `pressed`, `color={swatchColor}`; key order (`byKeyName`); the ferries' twelve wrap 8px apart; Caltrain has none. `pane/OnTheMap.tsx`, `pane/OnTheMap.module.css`, `pane/systemKeys.tsx`.
- `cardWords.ts` › `cardNote`, `words.ts` › `systemNote`: "6 lines · 38 trains · …", "3 of 6 lines · 31 trains · …" with the count from the view's vehicles on drawn lines, "Off · 6 lines", routes and boats for the ferries. Caltrain's one line is not counted (reading: the count is for systems with chips). `setStatus` keeps its sentences. A sentence for a train let go because its line was switched off.
- The geographic map: `network.ts` › `lineFeatures`, `stopFeatures`, `trainLayers.ts` › `frame`, `soloStops.ts` each take `off` (default empty) and leave out a switched-off line, its trains, its dots and a station only it serves; `controller.ts` › `setSystems(on, off?)`. A line's own colour still needs its system on alone; Bay's framing still fits systems.
- `islands/BayMap.tsx`: `Drawn` in place of the bare systems state where it is saved, drawn and handed down; every change through `switched`; a picked train whose line or system goes off is let go with one polite line.
- Lines view (item 6): `lines.tsx` and `live.tsx` pass `drawnLines(...)`. Motion on the diagram: the stroke Departs (220 ms) and the bundle closes with Carry (320 ms), at once under reduced motion; if Carry on path geometry is not within reach, redraw at once and list it as a difference.
- `bay.tsx`: the picked card, On the map, "Caltrain trains now" with its key, positions line and stage 2's link, the stations. `data-after-pick` stays on the trains' heading.
- `e2e/map-line-switches.spec.ts` (new), the order and card-note cases in `e2e/map-pane.spec.ts`, `docs/map.md` › Systems.

**Commits.** (1) state and rule; (2) the chips, the card's words, the kit commit beside it; (3) the map follows, a pick let go; (4) the Lines view follows; (5) On the map first; (6) browser tests and docs.

**Checks.** As stage 2, plus `pnpm ds:build` (the kit changed), `map-line-switches`, `map-pane`, `map-lines`. The brief's browser list as written (six chips pressed; Green off; the last line off; Green on from off; the system's switch; a reload; the order; keyboard path; axe with a card open and some lines off).

**Hands on.** `Drawn`, `switched`, `drawnLines`, `LINES_KEY`; `lineLabel`, `lineSaid`; `systemLines` with ids; `SystemCard chips`.

**Risks.** Many existing assertions name card notes ("38 trains · …") and the pane's order: change them to the new words, never loosen them. The ferries' and regional rail's off note loses its operators' names to "Off · 12 routes" and "Off · 2 lines" (the canvas's rule); list it as a (call).

## Stage 4: WP31 (#269, #236): picks and the strip (A), trains and the gesture (B)

**Goal.** Every system's trains sit on the diagram; a train, a station or a line is picked from the picture; the pane holds one line at a time as a strip of real buttons.

### Part B (Neon): files, all new

`baymap/lines/{trains.ts,Trains.tsx,Trains.module.css,gesture.ts}`, `baymap/lines/{trains.test.ts,Trains.test.tsx,gesture.test.ts}`, `e2e/map-lines-trains.spec.ts`. B changes no existing file. **B writes the three modules with their final exports first**, before any behaviour, so A's imports resolve.

### Part A (Claude): files

`islands/BayMap.tsx`, `baymap/selection.ts`, `baymap/history.ts`, `baymap/words.ts`, `baymap/modes.ts`, `baymap/lines/{lines.tsx,live.tsx,lines.module.css,Diagram.tsx,Diagram.module.css,model.ts}` (only what a pick or the ring needs), new `baymap/lines/{Strip.tsx,Strip.module.css,StationCard.tsx,strip.ts}` and tests, `e2e/map-lines-live.spec.ts` (new), cases in `e2e/map-lines.spec.ts` and `e2e/map-modes.spec.ts`, `docs/map.md`, `docs/roadmap/wp26-system-lists.md` (its note only). `lineLabel.ts` exists from stage 3 and is used as it is.

**No file is in both.** If B needs something in `model.ts` or `Diagram.tsx` it asks in reviewContext; A does not create or edit B's files, and until they are on disk ignores only their missing-module errors.

### The interface stage 4 fixes

```ts
// trains.ts (B): pure
/** Where a vehicle is on its line, in user units along DiagramLine.points: between prev and next by alongAt (baymap/moving.ts)
 *  over their two alongM; on the stop it stands at; at its next stop with no prev; null if its line or stops aren't in the model. */
export function trainS(m: DiagramModel, v: NetworkVehicle, now: number): { line: string; s: number } | null;
/** The same as a point of the drawing, or null when its line isn't drawn. */
export function trainXY(m: DiagramModel, v: NetworkVehicle, o: { drawn: ReadonlySet<string>; size: DiagramSize; now: number }): { x: number; y: number } | null;

// Trains.tsx (B)
export type TrainsLayerProps = {
  model: DiagramModel;
  drawn: ReadonlySet<string>;                 // drawnLines(...) from stage 3
  size: DiagramSize;
  /** The list the map's layers get (BayMap.tsx › vehiclesRef): the network view's vehicles with the timetable's Caltrain trains.
   *  null until the stream or the timetable has given any: draw nothing. */
  vehicles: NetworkVehicle[] | null;
  /** Caltrain's chips: service and direction by train number, from the island's `positions`. */
  caltrain: ReadonlyMap<string, { service: "express" | "limited" | "local"; direction: "nb" | "sb" }>;
  /** Each line's colour for its dots: swatchColor(system, color). */
  colorOf(line: string): string;
  /** The page's clock in ms (BayMap.tsx › pageClock), never Date.now(). */
  clock(): number;
  reduced: boolean;
  /** `?train=` as the island holds it: that mark is the Badge. */
  picked: string | null;
  /** A tap or click on a mark, with the id selection.ts reads. The island decides pick or let go. */
  onPick(id: string): void;
  /** A train whose row has focus in the strip: its mark is ringed. */
  ringed?: string | null;
};
export function TrainsLayer(p: TrainsLayerProps): JSX.Element;

// gesture.ts (B)
/** A pinch, or ctrl and the wheel, on the region: one step per gesture, with the point under the fingers or pointer in client px. Returns its undo. */
export function attachSizeGesture(region: HTMLElement, o: { step(dir: 1 | -1, at: { x: number; y: number }): void }): () => void;
```

- **Mounting (A):** `live.tsx` renders `<Diagram …><TrainsLayer …/></Diagram>`; the layer is `<div data-trains aria-hidden="true">` filling the drawing's box and places its marks from `pointAt` times `SCALE[size]`. `lines.tsx` calls `attachSizeGesture(region, { step })` with its own step (which now keeps the given point where it was) and sets `touch-action: pan-x pan-y` on the region. The zoom buttons stay.
- **A mark (B):** `<button type="button" tabindex="-1" data-train="<id>" data-line data-system data-state="reported|ageing|estimated|timetable">` with a 44px target, plus `data-picked` and `data-ringed`. Caltrain at `lines` and `stops`: the kit `TrainChip` `sm` on the side its station names are not, with an arrow for its way; another system's: the kit `TrainMark` with `color`, state from `chips.ts` › `netMarkState`; at `network` a 7px dot in the line's colour (Caltrain's in Signal red) on its trunk; picked: `baymap/Badge.tsx` at 28px with the Signal pulse. No tail, no ring. Between reports it moves along its run by the clock; a new report is a Glide along the line of at most 600 ms (`moving.ts` › `corrected`); under reduced motion it holds until the next report. Figures never fade.
- **The address (A, `selection.ts`):** `?train=<id>` as now. `?stop=<system>:<id>`: another system's station id is already that (`bart:901109`); a Caltrain station is `caltrain:<id>`. `readStop(search)` gives the network file's station id or null (anything else ignored); `withStop(url, id)`; `withStop` drops `train` and `withPick` drops `stop`. Always `replaceState`, never stored. The chosen line is state only.
- **The pick's callbacks (A, in the island, handed to `LinesView`):** `onPick(id: string | null)` (the existing one, so the card, the polite line and `?train` are the map's own), `onPickStop(id: string | null)`, `onLine(id: string)`. On the diagram A listens on the region by delegation: `[data-train]` goes through `TrainsLayer.onPick`; `[data-station]` picks the station (a Caltrain stop's link is prevented and picks too; its card has the links to its Area and platforms); `[data-line]`, `[data-line-name]` and `[data-end]` choose the line; anything else lets a pick go. Escape and the card's close do too, and return focus to the row that made the pick.

### Part A's build

- **Commits (milestones 2 to 6).** (2) The pick: `?stop=`, the delegation, `Diagram` props `chosen`, `pickedStop`, `ringedStop` (the mark turned over with its name at every size, the chosen line's casing 1px heavier, the ring), `StationCard.tsx` as board 2 (name and system, its lines as action Chips "Show Millbrae on the BART Red line", `labels.ts` › `changeFor` in words, a Caltrain station's two links, no departure time). (3) The strip's stops: `strip.ts` (pure: the rows of a line, stops, trains between them, folds of three or more quiet Muni or VTA stops that never fold round a train) and `Strip.tsx`: a real `<select>` labelled "Line" with an `<optgroup>` for each system and `lineSaid` options, a switched-off system's group disabled and labelled "(switched off)"; Caltrain's stops as links with the Express badge and note, others as `aria-pressed` buttons; other lines of the stop's system as Chips named "Show this stop on the Green line" that choose the line and put the same stop in view and in focus. (4) The strip's trains: Caltrain's rows as `pane/TrainsNow.tsx` › `TrainList` with the direction said, others with `pane/Picked.tsx` › `KindTile`, `TrainMark` with `color`, every word from `words.ts` › `otherTrainParts`, each a button with `aria-pressed` and `data-train-row`; the heading's count only once the stream has answered (`lib/heard.ts`); loading as the kit Skeleton, "No trains on this line right now", and the no-live-data sentence; focus on a row sets `ringed` and scrolls its mark into view; a pick on the diagram scrolls its row into view without moving focus. (5) Where it opens (a pick in the visible part, clear of the 400px pane from 900px and of the sheet's peek under it, else San Francisco) and the phone (a line chosen on the diagram raises the sheet from peek to half at the strip; a train picked at peek raises it to half at its card; the glance is the Bay's or the pick's). (6) Browser tests, `docs/map.md`.
- **Where the code sits.** The Lines pane (the picked card or the station card, On the map, the strip) is composed in `live.tsx`, the lazy part; the core renders it in the sheet in Lines mode through the Lines mode and keeps the Bay's and the Area's panes as they are. `?stop` reading and the callbacks are the only growth in the core.
- **Words.** The region is renamed "Diagram of Bay Area rail lines and ferries. It scrolls. Every train and station is also in the list after it, one line at a time." A row is said in full ("Green line to Daly City, between Union City and South Hayward, estimated from BART's stop times"). **Reading chosen:** another system's pick says board 29's sentence where the view gives the line ("Following the Green line train to Daly City.") and today's where it doesn't; letting go keeps today's sentences, which begin "Stopped following"; listed as a difference. The hover card (WP24) is not shown on this view.
- **WP25 and WP27 are not built:** the station card heads the pane, in the sheet under 900px; the sheet is `main`'s.

### Tests and checks

- B: `trains.test.ts` (between two stops, standing, no previous stop, against the line's order, a line not drawn, a vehicle whose stop the model lacks); `Trains.test.tsx` (a mark for each state, Caltrain's chip, the 7px dot at `network`, the Badge when picked, `aria-hidden` and `tabindex`, nothing while `vehicles` is null); `gesture.test.ts` (ctrl and wheel, a two-pointer pinch, one step per gesture, a plain wheel left alone). `map-lines-trains.spec.ts`: a BART mark lies on its line between its two stops at each size; a pinch and ctrl-wheel step the size and the page does not zoom.
- A: unit tests for `readStop` and one pick at a time, the strip's rows and folds, a row's words (estimated, reported, timetable, destination or a stop missing), a line with no trains, the chosen line following a pick. `map-lines-live.spec.ts` on `e2e/fixtures/network.json`: the brief's list, the keyboard path from the select to a BART train picked and back, axe with a train and with a station picked.
- Both run only `pnpm --filter @caltrip/web exec vitest run <their files>`. No build: the e2e specs are written to the contract above and first run by the reviewers on the gate's build; on a repair visit a writer may run its spec against the `dist/` the gate left, on its own port (4401 for A, 4402 for B), if it has not changed app code since.

**Risks.** Two unrun browser specs meet for the first time at review: keep selectors to the data attributes fixed here. `/map/lines/` under 70 KB and other pages within 300 B: everything new is in the lazy part. Caltrain's chip side and arrow depend on which side the layout puts names; B reads `DiagramStation.side`.

## Stage 5: the whole branch

**Goal.** Prove the branch and write it down. No new features; fixes only for what verification finds.

**Verify, in this order, each its own call:** `pnpm build`, `pnpm check`, `pnpm ds:build`; `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build`; `E2E_PORT=4401 pnpm --filter @caltrip/web e2e`; `pnpm qa:browser --no-js` (its routes now hold `/map/lines/`); `pnpm live:test` only if `services/live` changed (it should not have). All green, or the failing command, its output, and whether `main` fails the same way. No test weakened, skipped or deleted. Leave `apps/web/dist/` as the e2e build.

**Write.**
- `docs/handoff/lines-diagram.md`, `lines-live.md`, `line-switches.md` from `docs/handoff/TEMPLATE.md`, each with its pictures under `docs/handoff/<package>/` (taken with `pnpm qa:browser --routes /map/lines/ --out docs/handoff/<package>` and Playwright for the states the briefs name: the diagram at each size in both themes at 1440 and 390; a picked train and a picked station; a card open with some lines off). In each: every (call) built, every difference from the canvas (and from board 90 and board 87 where the brief asks), every "Done when" box as met, not met or not checked here, and why. The boxes that need a phone or the Pages preview are not checked here. `lines-diagram.md` starts from the skeleton's eight places and gives the shortcut control's new measure and the first-script figures; each gives its before and after.
- `docs/handoff/lines-run.md`: the one pull request's description from `.github/pull_request_template.md` (what changed by package; how it was verified in the commands' own words; what is illustrative; closes #268, #269, #270 and #236), and what the owner still checks on a phone and on the preview.
- `docs/kit.md` and the READMEs of Chip, TrainMark and SystemCard; `docs/map.md` (Pages and shortcuts, Lines, Systems, Every system's trains no longer pointer-only, Picking a train, The sheet, Tests, Performance budget); `docs/data.md` › Diagram; `docs/roadmap.md` (the three packages built in one run, WP29's item 1 only, what waits for WP25 and WP27).

**Commits.** One for fixes if any, one for the handoffs and pictures, one for the specs.

**Risks.** A red command that is also red on `main` is reported, not fixed here unless it is in this run's paths. The Design System is not republished.