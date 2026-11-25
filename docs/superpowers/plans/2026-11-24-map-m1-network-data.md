# Map M1: Network Data and Bay Tiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One weekly-refreshed data set describing every rail and ferry system a Caltrain rider can change to, and basemap tiles for the whole Bay.

**Architecture:** A new builder in `tools/map` reads the 511 regional GTFS once and writes the network (systems, lines with their stops in order, stations, which Caltrain stations connect to what) into `packages/data/generated/`, where both the web build and the live service read it. The same run rebuilds the bus connections for a current weekday and Saturday and the stations place search uses. A workflow refreshes all of it weekly by PR. The tile box widens from the Caltrain corridor to the Bay.

**Tech Stack:** Node 26 ESM scripts with `node:test` (tools/map), TypeScript and Vitest (`@caltrip/data`, `apps/web`), GitHub Actions, go-pmtiles through the existing `tiles` tooling.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Systems, Stations, Data: the network, Open checks. Read it first.

## Global Constraints

- The devbox has no secrets. Everything is built and tested against fixture zips; real data comes from a workflow that holds `TRANSIT_511_API_KEY`. Use that secret name; invent none; never print a value.
- No hand-typed stops, lines or times. Everything in a generated file comes from a feed, and the file's `about` names the feed and its version.
- No agency logo or wordmark. Line colours are colours.
- Budgets, checked without network by `pnpm --filter @caltrip/map-tools check`: `network.json` at or under **150 KB gzip**, `network-timetables.json` at or under **60 KB gzip**, `stops.json` at or under **15 KB gzip**, dev tiles at or under **2 MB**, hosted tiles at or under **40 MB**.
- Generated JSON is deterministic: sorted, rounded (coordinates to 5 decimals, metres to whole numbers), so a rebuild with the same feed is byte-identical.
- A station connects to a system when one of that system's stations is within **450 m** of it.
- Systems and their 511 operators: `caltrain` CT, `bart` BA, `vta` SC (light rail only), `muni` SF (lines J K L M N T only), `ferry` SB and GF, `rail` CE and AM.
- Never commit `dist/`, `.astro/`, `node_modules/` or `tools/map/.cache/`.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **An operator is missing from the regional feed, or has no `shapes.txt` rows.** The build still succeeds: a missing operator leaves its system with no lines, and a route with no shape is drawn stop to stop. Pinned in Task 2.
2. **A shape doubles back on itself** (a Muni terminal loop, an out-and-back ferry). Stops must come out in travel order with rising distances, not snapped to the nearer pass. Pinned in Task 2.
3. **A line has no trips on the chosen weekday** (a seasonal ferry). It is still built, from its longest shape on any day. Pinned in Task 2.
4. **`stops.json` is missing, or is the HTML home page** (what production served until now). Place search still works with Caltrain alone, online and offline. Pinned in Task 7.
5. **The feed changes a `stop_id` or drops a system between weekly runs.** Station and line ids don't depend on row order, and the checks fail loudly if Caltrain, BART, VTA or Muni comes out empty. Pinned in Tasks 2 and 3.

## File structure

| Path | Responsibility |
| --- | --- |
| `packages/data/src/network/types.ts` (new) | The network's types and the six systems' names and defaults |
| `packages/data/src/network/index.ts` (new) | Re-exports and two lookups |
| `packages/data/generated/network.json`, `network-timetables.json` (new, generated) | The data |
| `tools/map/lib/network.mjs` (new) | Pure builder: GTFS tables in, network out |
| `tools/map/build-network.mjs` (new) | CLI: feed, corridor and overrides in; three files out |
| `tools/map/interchanges.json` (new) | Hand-kept exceptions to the 450 m rule |
| `tools/map/build-stops.mjs`, `.github/workflows/stops.yml` (deleted) | Folded into the above |
| `tools/map/build-connections.mjs`, `lib/gtfs.mjs` | A current weekday and Saturday (#128) |
| `tools/map/lib/paths.mjs`, `build-tiles.mjs`, `check-assets.mjs` | `BAY_BBOX`, budgets, invariants |
| `.github/workflows/network-refresh.yml` (new) | The weekly PR |
| `apps/web/src/lib/places.ts`, `src/pages/404.astro`, `src/pages/sw.js.ts` | #164 |

---

### Task 1: Network types in `@caltrip/data`

**Files:**
- Create: `packages/data/src/network/types.ts`, `packages/data/src/network/index.ts`
- Modify: `packages/data/src/index.ts`, `packages/data/package.json` (`exports`)
- Test: `packages/data/test/network.test.ts`

**Interfaces:**
- Produces (every later package uses these exact names):

```ts
export type SystemId = "caltrain" | "bart" | "vta" | "muni" | "ferry" | "rail";
export const SYSTEMS: readonly SystemId[]; // in that order
export const SYSTEM_NAME: Record<SystemId, string>; // "Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"
export const SYSTEM_DEFAULT_ON: Record<SystemId, boolean>; // ferry and rail false, the rest true
export type LngLat = [lon: number, lat: number];
export interface NetworkLine { id: string; name: string; color: string; routeIds: string[]; shape: LngLat[]; lengthM: number; stops: { station: string; alongM: number }[] }
export interface NetworkStation { id: string; name: string; lon: number; lat: number; stopIds: string[] }
export interface NetworkSystem { id: SystemId; operators: string[]; lines: NetworkLine[]; stations: NetworkStation[] }
export interface Network { about: { feed: string; version: string; built: string; weekday: string; saturday: string }; systems: NetworkSystem[]; interchanges: Record<string, SystemId[]> }
export interface NetworkTrip { id: string; system: SystemId; line: string; days: ("weekday" | "saturday" | "sunday")[]; stops: [station: string, time: string][] }
export interface NetworkTimetables { about: Network["about"]; trips: NetworkTrip[] }
export function lineById(network: Network, id: string): NetworkLine | undefined;
export function interchangesOf(network: Network, caltrainStationId: string): SystemId[]; // [] when none
```

- `color` is the agency's own, `"#rrggbb"` lower case. `id`s: a line is `"<system>:<slug>"`, a station `"<system>:<slug>"`, except Caltrain's, which keep the ids the app already uses (`"millbrae"`). `time` is `"HH:MM"` on the service day and may pass 24:00, as `HHMM` in `types.ts` already does.
- `routeIds` and `stopIds` are the regional feed's own ids, written exactly as it writes them, operator prefix included (`"BA:Red-N"`, `"SF:N"`). The live service matches 511's real-time feeds against them, so they are never trimmed or re-cased.
- `package.json` `exports` gains `"./network": "./src/network/index.ts"`, `"./generated/network.json"` and `"./generated/network-timetables.json"`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { interchangesOf, lineById, SYSTEMS, SYSTEM_DEFAULT_ON, SYSTEM_NAME, type Network } from "../src/network/index.ts";

const tiny: Network = {
  about: { feed: "RG", version: "t", built: "2026-11-24T00:00:00Z", weekday: "20261125", saturday: "20261128" },
  systems: [{ id: "bart", operators: ["BA"], stations: [], lines: [{ id: "bart:red", name: "Red", color: "#ff0000", routeIds: ["BA:Red-N", "BA:Red-S"], shape: [[-122.4, 37.6], [-122.39, 37.61]], lengthM: 1420, stops: [] }] }],
  interchanges: { millbrae: ["bart"] },
};

describe("network", () => {
  it("names six systems, with ferries and regional rail off at first", () => {
    expect(SYSTEMS).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
    expect(SYSTEMS.filter((s) => !SYSTEM_DEFAULT_ON[s])).toEqual(["ferry", "rail"]);
    expect(SYSTEM_NAME.vta).toBe("VTA light rail");
  });
  it("finds a line and a station's connections", () => {
    expect(lineById(tiny, "bart:red")?.name).toBe("Red");
    expect(lineById(tiny, "bart:none")).toBeUndefined();
    expect(interchangesOf(tiny, "millbrae")).toEqual(["bart"]);
    expect(interchangesOf(tiny, "palo-alto")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm --filter @caltrip/data test -- network`
Expected: FAIL, cannot resolve `../src/network/index.ts`.

- [ ] **Step 3: Write `types.ts` and `index.ts`** with exactly the names above, and add `export * from "./network/index.ts";` to `src/index.ts`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @caltrip/data check`
Expected: PASS, 0 type errors.

- [ ] **Step 5: Commit** `data: network types (systems, lines, stations, interchanges)`

---

### Task 2: The builder's core

**Files:**
- Create: `tools/map/lib/network.mjs`
- Test: `tools/map/test/build-network.test.mjs` (uses the existing `test/fixture-zip.mjs`)

**Interfaces:**
- Consumes: `openZip`, `rows`, `table`, `servicesOn` from `lib/gtfs.mjs`; `distance`, `simplify`, `nearestOnLine`, `projector` from `lib/geo.mjs`.
- Produces:

```js
export const SOURCES = [
  { system: "bart", operators: ["BA"], routeTypes: ["1"], groupBy: "color" },
  { system: "vta", operators: ["SC"], routeTypes: ["0"] },
  { system: "muni", operators: ["SF"], routeTypes: ["0"], shortNames: ["J", "K", "L", "M", "N", "T"] },
  { system: "ferry", operators: ["SB", "GF"], routeTypes: ["4"], timetable: true },
  { system: "rail", operators: ["CE", "AM"], routeTypes: ["2"], timetable: true },
];
export const INTERCHANGE_METRES = 450;
export const SAME_STATION_METRES = 250;
export const SIMPLIFY_METRES = 15;
/** `zip` from openZip. `caltrain` is `{ line: LngLat[], stations: { id, name, at, measure }[] }`. Dates are "YYYYMMDD". */
export async function readNetwork(zip, { caltrain, weekday, saturday, sunday, overrides = { add: {}, remove: {} }, built, bbox }) // -> { network, timetables }
/** BART and VTA stations in the place-search shape (`{ about, stops: [{ id, name, agency, lat, lon }] }`), inside `bbox`. */
export function searchStops(network, bbox)
```

Rules the tests pin:
- A route belongs to a system when its `agency_id` is one of the source's `operators`, its `route_type` is listed, and, where `shortNames` is given, its `route_short_name` is listed.
- **A line** is one per route, or per `route_color` where `groupBy: "color"` (BART publishes a route per direction). Its shape is the longest shape among its trips running on `weekday` in direction 0; with none that day, the longest among all its trips. Simplified to `SIMPLIFY_METRES`.
- **A line's stops** are that trip's stops, each placed on the shape by walking forward from the previous stop's place, so a shape that doubles back keeps travel order. `alongM` never decreases.
- **A route with no shape** gets the straight line through its stops.
- **A station** is the stop's `parent_station` where there is one, else stops of one system within `SAME_STATION_METRES` sharing a name; `stopIds` lists every platform and the parent. Its id is `"<system>:<slug>"`, the slug made from the parent's `stop_id` (or, with no parent, the alphabetically first `stop_id` of the group) with the operator prefix dropped, never from row order.
- **Caltrain** comes from `caltrain`, not the feed: one line with id `"caltrain"`, `color: "#15171c"`, stops at each station's `measure`.
- **Interchanges:** each Caltrain station to every other system with a station within `INTERCHANGE_METRES`; then `overrides.add` and `overrides.remove`, both `{ [caltrainStationId]: SystemId[] }`. Systems are listed in `SYSTEMS` order.
- **Timetables** only for sources with `timetable: true`: every trip on `weekday`, `saturday` or `sunday`, its `days` saying which.
- Output is sorted (systems in `SYSTEMS` order, lines and stations by id) and rounded.

- [ ] **Step 1: Write the failing tests**

Build one fixture feed with `fixture-zip.mjs`, its ids prefixed with the operator as the regional feed's are (`BA:Red-N`, `BA:MLBR`, `SF:N`): agency `BA` with routes `BA:Red-N` and `BA:Red-S` (same `route_color` `ff0000`, a shape of 5 points from `[-122.40, 37.60]` to `[-122.36, 37.64]`, three stops, a parent station at the first, 60 m from a Caltrain station), agency `SF` with route `N` whose shape goes out 1 km and back along the same street with stops A, B (far end), C, a bus route `SF:22` (`route_type` 3) to be ignored, agency `GF` with a ferry route with no shape and trips only on Saturday, and no `SC` agency at all. `zip` is that feed opened; `shuffledZip` is the same feed with every table's rows in reverse order; `opts` is `{ caltrain, weekday: "20261125", saturday: "20261128", sunday: "20261129", built: "2026-11-24T00:00:00Z", bbox: BAY_BBOX }` with a three-station `caltrain` whose Millbrae is 60 m from the BART parent station.

```js
test("BART's two directions are one line per colour, with stops in order", async () => {
  const { network } = await readNetwork(zip, opts);
  const bart = network.systems.find((s) => s.id === "bart");
  assert.deepEqual(bart.lines.map((l) => [l.id, l.name, l.color, l.routeIds]), [["bart:red", "Red", "#ff0000", ["BA:Red-N", "BA:Red-S"]]]);
  const along = bart.lines[0].stops.map((s) => s.alongM);
  assert.deepEqual(along, [...along].sort((a, b) => a - b));
  assert.ok(Math.abs(bart.lines[0].lengthM - 5660) < 60); // the fixture's diagonal
});
test("a shape that doubles back keeps travel order", async () => {
  const n = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "muni").lines[0];
  assert.deepEqual(n.stops.map((s) => s.station), ["muni:a", "muni:b", "muni:c"]);
  assert.ok(n.stops[2].alongM > n.stops[1].alongM && n.stops[1].alongM > 900);
});
test("a route with no shape is drawn stop to stop, and one with no weekday trips is still built", async () => {
  const ferry = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "ferry");
  assert.equal(ferry.lines.length, 1);
  assert.equal(ferry.lines[0].shape.length, ferry.lines[0].stops.length);
});
test("a missing operator is an empty system, and buses are ignored", async () => {
  const { network } = await readNetwork(zip, opts);
  assert.deepEqual(network.systems.find((s) => s.id === "vta").lines, []);
  assert.equal(network.systems.flatMap((s) => s.lines).some((l) => l.routeIds.includes("SF:22")), false);
});
test("a platform's stop_id leads to its station, and ids don't depend on row order", async () => {
  const a = (await readNetwork(zip, opts)).network, b = (await readNetwork(shuffledZip, opts)).network;
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(a.systems.find((s) => s.id === "bart").stations[0].stopIds.includes("BA:MLBR-1"));
});
test("interchanges: within 450 m, then the overrides", async () => {
  assert.deepEqual((await readNetwork(zip, opts)).network.interchanges, { millbrae: ["bart"] });
  const o = { add: { "palo-alto": ["rail"] }, remove: { millbrae: ["bart"] } };
  assert.deepEqual((await readNetwork(zip, { ...opts, overrides: o })).network.interchanges, { "palo-alto": ["rail"] });
});
test("timetables only for ferries and regional rail", async () => {
  const { timetables } = await readNetwork(zip, opts);
  assert.deepEqual([...new Set(timetables.trips.map((t) => t.system))], ["ferry"]);
  assert.deepEqual(timetables.trips[0].days, ["saturday"]);
});
test("search stops are BART's and VTA's, in the shape place search reads", async () => {
  const { stops } = searchStops((await readNetwork(zip, opts)).network, BBOX);
  assert.deepEqual(Object.keys(stops[0]).sort(), ["agency", "id", "lat", "lon", "name"]);
  assert.ok(stops.every((s) => s.agency === "bart" || s.agency === "vta"));
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @caltrip/map-tools test`
Expected: FAIL, `lib/network.mjs` not found.

- [ ] **Step 3: Implement `readNetwork` and `searchStops`** to the rules above. Stream `stop_times.txt` with `rows` (it is the large table); load the rest with `table`.

- [ ] **Step 4: Run the tests.** Expected: PASS.

- [ ] **Step 5: Commit** `map-tools: build the network from the regional GTFS`

---

### Task 3: The CLI, its three files, and the checks

**Files:**
- Create: `tools/map/build-network.mjs`, `tools/map/interchanges.json` (`{ "add": {}, "remove": {} }`)
- Delete: `tools/map/build-stops.mjs`, `tools/map/test/build-stops.test.mjs`, `.github/workflows/stops.yml`
- Modify: `tools/map/lib/paths.mjs`, `tools/map/check-assets.mjs`, `tools/map/package.json`

**Interfaces:**
- Consumes: `readNetwork`, `searchStops` (Task 2); `feed("RG")` from `lib/gtfs.mjs`; `apps/web/src/map/data/corridor.json` and the Caltrain station names from `packages/data/generated/caltrain.json`.
- Produces: `pnpm --filter @caltrip/map-tools network` writes `packages/data/generated/network.json`, `packages/data/generated/network-timetables.json` and `apps/web/public/places/stops.json`. Flags: `--gtfs-rg=<zip>` (already understood by `feed`), `--out=<dir>` (the tests use it), `--refresh`.
- `lib/paths.mjs` gains `export const DATA_GENERATED = resolve(REPO, "packages/data/generated");` and `export const BAY_BBOX = [-123.1, 36.9, -121.2, 38.3];`. `BBOX` (the Caltrain corridor) stays for places and search stops.
- `package.json`: the `stops` script becomes `"network": "node build-network.mjs"`.

- [ ] **Step 1: Write the failing test** in `build-network.test.mjs`: run the CLI with `--gtfs-rg=<fixture> --out=<tmp>` and assert the three files exist, parse, and that a second run writes identical bytes.

- [ ] **Step 2: Run it and see it fail.** `pnpm --filter @caltrip/map-tools test`

- [ ] **Step 3: Write `build-network.mjs`.** The service dates are the first Wednesday, Saturday and Sunday on or after today that the feed's calendar covers (Task 4's `serviceDates`; until Task 4, inline the Wednesday and Saturday). Print one line per system: lines, stations.

- [ ] **Step 4: Extend `check-assets.mjs`.** While `network.json` is absent it prints `network.json not built yet` and passes (Task 6 removes that allowance). When present it fails unless: gzip sizes are inside the budgets; `caltrain`, `bart`, `vta` and `muni` each have at least one line; every line has at least 2 stops with non-decreasing `alongM` no greater than `lengthM`; every stop names a station of its system; every `interchanges` key is a Caltrain station id; every coordinate is inside `BAY_BBOX`.

- [ ] **Step 5: Run** `pnpm --filter @caltrip/map-tools check`. Expected: PASS, with the "not built yet" line.

- [ ] **Step 6: Commit** `map-tools: one builder for the network, its timetables and search stops`

---

### Task 4: Connections from a current weekday and Saturday (#128)

**Files:**
- Modify: `tools/map/lib/gtfs.mjs`, `tools/map/build-connections.mjs`, `tools/map/check-assets.mjs`, `packages/data/src/types.ts` (`Connection`), `apps/web/src/pages/stations/[id].astro`, `apps/web/src/islands/ConnectionListIsland.tsx`
- Test: `tools/map/test/service-dates.test.mjs`, `tools/map/test/build-connections.test.mjs`

**Interfaces:**
- Produces: `export async function serviceDates(zip, from /* Date */) // -> { weekday, saturday, sunday } as "YYYYMMDD"`: the first Wednesday, Saturday and Sunday on or after `from` inside the feed's `feed_info` or calendar range; if `from` is past the range, the last ones inside it.
- `Connection` gains `days?: "daily" | "weekdays" | "weekends"` and `more?: number` (bus routes beyond the six drawn). Both optional, so nothing else breaks.
- `connections.json`'s `source` reads: `511 SF Bay regional GTFS (operator RG): routes stopping within 350 m of each station on <weekday> and <saturday>`.
- `build-connections.mjs` takes `--out=<dir>`. The per-station files in `apps/web/public/map/connections/` keep their shape; the map still draws them.

- [ ] **Step 1: Write the failing tests.**

```js
test("the first Wednesday and Saturday on or after a date, inside the feed", async () => {
  assert.deepEqual(await serviceDates(zip, new Date("2026-11-24T12:00:00Z")), { weekday: "20261125", saturday: "20261128", sunday: "20261129" });
});
test("past the feed's end, the last ones inside it", async () => {
  assert.equal((await serviceDates(zip, new Date("2027-06-01T12:00:00Z"))).weekday, "20270127"); // the fixture ends 2027-01-31
});
test("a route is listed with the days it serves the station", async () => {
  const cards = builtCards["palo-alto"];
  assert.equal(cards.find((c) => c.name === "VTA buses").days, "daily");
  assert.equal(cards.find((c) => c.name === "Weekend shuttle").days, "weekends"); // was dropped before
});
test("buses beyond the six drawn are counted", async () => {
  assert.equal(builtCards["san-jose-diridon"].find((c) => c.kind === "bus").more, 2);
});
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** A route connects when it stops within 350 m with at least 4 trips on either date. `days` is `daily` when it qualifies on both.
- [ ] **Step 4: Show it on the station page.** A card's summary line ends with "· weekdays" or "· weekends" when not daily; a bus card with `more` ends with a link "+2 more on VTA" to the card's `href`. The source line under the cards names both dates in words ("Wed Nov 25 and Sat Nov 28"). No times are shown, as now.
- [ ] **Step 5: Run** `pnpm --filter @caltrip/map-tools check && pnpm --filter @caltrip/web test`. Expected: PASS.
- [ ] **Step 6: Commit** `data: connections from a current weekday and Saturday`

---

### Task 5: Tiles for the Bay

**Files:**
- Modify: `tools/map/build-tiles.mjs` (use `BAY_BBOX`), `tools/map/check-assets.mjs`, `apps/web/public/map/dev.pmtiles` (rebuilt), `tools/map/README.md`
- Test: `tools/map/test/bay-box.test.mjs`

- [ ] **Step 1: Write the failing test.**

```js
const inside = ([lon, lat]) => lon >= BAY_BBOX[0] && lon <= BAY_BBOX[2] && lat >= BAY_BBOX[1] && lat <= BAY_BBOX[3];
test("the Bay box holds every place a drawn system reaches", () => {
  for (const p of [[-121.78, 38.018] /* Antioch */, [-122.353, 37.937] /* Richmond */, [-122.51, 37.945] /* Larkspur */, [-122.26, 38.1] /* Vallejo */, [-121.567, 37.004] /* Gilroy */, [-121.9, 37.7] /* Dublin */]) assert.ok(inside(p));
});
```

- [ ] **Step 2: Run and see it fail** (`BAY_BBOX` is not yet used by the tiles check).
- [ ] **Step 3: Point `build-tiles.mjs` at `BAY_BBOX`** and make `check-assets.mjs` fail unless the dev archive's header bounds cover `BAY_BBOX` (read with `openArchive`).
- [ ] **Step 4: Rebuild the dev fixture.** Run: `pnpm --filter @caltrip/map-tools tiles:dev`. Expected: a file at or under 2 MB. If it is over, lower the dev build's top zoom from 10 to 9 and say so in the README.
- [ ] **Step 5: Build the hosted tiles.** Run the existing `tiles` workflow on your branch (`gh workflow run tiles.yml --ref <branch>`). Expected in its summary: the archive's size, at or under 40 MB. The object name does not change, so production picks it up. If it is over 40 MB, cut zoom 14 outside the corridor `BBOX` and note it in the handoff.
- [ ] **Step 6: Run** `pnpm --filter @caltrip/map-tools check`. Expected: PASS.
- [ ] **Step 7: Commit** `map-tools: tiles for the whole Bay`

---

### Task 6: The weekly refresh, and the first real build

**Files:**
- Create: `.github/workflows/network-refresh.yml`
- Modify: `tools/map/check-assets.mjs` (the files are now required), `packages/data/test/network.test.ts`
- Generated and committed: `packages/data/generated/network.json`, `network-timetables.json`, `apps/web/public/places/stops.json`, `apps/web/src/map/data/connections.json`, `apps/web/public/map/connections/*.json`

**Interfaces:**
- Produces: a workflow named `network-refresh`, on `schedule` (Mondays 13:00 UTC) and `workflow_dispatch`, the same shape as `gtfs-refresh.yml`: check out `main`, run `pnpm --filter @caltrip/map-tools network` and `connections` with `TRANSIT_511_API_KEY`, `pnpm build && pnpm check`, and open or update one PR from `data/network-refresh` with a summary (lines and stations per system, connections added and removed per station). One 511 request per run.

- [ ] **Step 1: Write the workflow.** Mask the key as `gtfs-refresh.yml` does.
- [ ] **Step 2: Get the first real build onto your branch.** A workflow that is not yet on `main` can't be dispatched, so add a temporary `push:` trigger for your branch and an `actions/upload-artifact` step for the generated files; push; download the artifact with `gh run download`; copy the files into place. Then remove the temporary trigger and the upload step.
- [ ] **Step 3: Record what the feed held.** In the handoff, a table of systems with their line and station counts, and any system that came out empty (Golden Gate Ferry, ACE and Capitol Corridor are the ones in doubt). An empty `ferry` or `rail` is acceptable; an empty `bart`, `vta` or `muni` is a failure to fix.
- [ ] **Step 4: Make the files required** in `check-assets.mjs` (delete the "not built yet" allowance), and add to `packages/data/test/network.test.ts`:

```ts
import network from "../generated/network.json";
it("the committed network has the systems riders change to", () => {
  const n = network as unknown as Network;
  for (const id of ["caltrain", "bart", "vta", "muni"] as const) expect(n.systems.find((s) => s.id === id)!.lines.length).toBeGreaterThan(0);
  expect(interchangesOf(n, "millbrae")).toContain("bart");
  expect(interchangesOf(n, "san-jose-diridon")).toContain("vta");
  expect(interchangesOf(n, "mountain-view")).toContain("vta");
  expect(lineById(n, "caltrain")!.stops).toHaveLength(30);
});
```

- [ ] **Step 5: Run** `actionlint .github/workflows/network-refresh.yml && pnpm build && pnpm check`. Expected: PASS.
- [ ] **Step 6: Commit** `data: the network, built from 511's regional feed; refreshed weekly`

---

### Task 7: Place search survives a missing stops file (#164)

**Files:**
- Modify: `apps/web/src/lib/places.ts`, `apps/web/src/pages/sw.js.ts`
- Create: `apps/web/src/pages/404.astro`
- Test: `apps/web/test/places-load.test.ts`, `apps/web/test/sw-places.test.ts`

- [ ] **Step 1: Write the failing tests.**

```ts
it("a stops file that is missing, or is HTML, means no other agencies, not a failure", async () => {
  for (const res of [new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } }), new Response("", { status: 404 }), Response.error()]) {
    fetchMock.mockResolvedValueOnce(res);
    expect(await loadStops()).toEqual([]);
  }
});
it("places load when stops can't", async () => {
  // places.json answers, stops.json rejects
  expect((await loadPlaces()).places.length).toBeGreaterThan(0);
});
```

and in `sw-places.test.ts`: on `activate`, entries under `/places/` in the previous cache are copied into the new one before the old cache is deleted.

- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/web test -- places`
- [ ] **Step 3: Fix `loadStops`** to resolve `[]` on any failure or non-JSON body, and make "Use my location" not wait on it. Fix the worker's `activate`.
- [ ] **Step 4: Add `404.astro`:** the site's layout, "This page doesn't exist", links to Now and Stations. Astro writes `404.html`, so Pages answers unknown paths with a real 404.
- [ ] **Step 5: Run** `pnpm build && pnpm check`. Expected: PASS; `apps/web/dist/404.html` exists.
- [ ] **Step 6: Commit** `stations: place search works without the stops file; a real 404 page`

---

### Task 8: Specs and handoff

**Files:** `docs/data.md` (a Network section), `docs/map.md` › Data, `tools/map/README.md`, `docs/handoff/network-data.md` (from `docs/handoff/TEMPLATE.md`)

- [ ] **Step 1: Write them.** The handoff carries Task 6's table, the tile sizes, and the answer to the two open checks this package owns (wider tiles under 40 MB; which of Golden Gate Ferry, ACE and Capitol Corridor are in the feed, and with shapes).
- [ ] **Step 2: Verify** with `pnpm build && pnpm check`, and on the PR's preview: `/stations/?q=fremont` lists BART stations; `/no-such-page/` answers 404; a station page's connections name their days.
- [ ] **Step 3: Commit** `docs: the network in the data spec; network-data handoff`

## Self-check before the PR

- Every budget in Global Constraints is printed by `pnpm --filter @caltrip/map-tools check`.
- `git grep -n "build-stops\|stops.yml"` returns nothing.
- The PR closes #128, #137 and #164, and says PR #129 (the one-off stops file) can be closed in its favour.
