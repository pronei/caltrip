# Generic Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

This plan is kept as written, for the record. Where the build differs (fares in two modules, `routeTypes` optional, `--zip=` refused, and the rest), the spec's [As built](../specs/2027-01-01-generic-core-design.md#as-built) section is the truth.

**Goal:** One generic model (region, system, line, stop, trip, fare policy) and one registry of systems in `@caltrip/data`, with Caltrain's schedule and the Bay network rebuilt through them byte for byte.

**Architecture:** New modules under `packages/data/src/core/` hold the model, the registry, a single-agency GTFS reader (`readSystem`) and fares. `parseGtfs` becomes `readSystem` followed by a Caltrain view that owns every Caltrain convention. The regional reader in `tools/map` stays its own reader but takes its systems from the registry, and the `Network*` types become views of core types. Golden files recorded before any refactor prove nothing a rider or the live service receives has changed.

**Tech Stack:** TypeScript and Vitest (`@caltrip/data`), Node ESM scripts with `node:test` (`tools/map`), Node's type stripping so `.mjs` tools import the registry's `.ts` directly.

**Spec:** [`docs/superpowers/specs/2027-01-01-generic-core-design.md`](../specs/2027-01-01-generic-core-design.md). Read it first; it says what is out of scope.

## Global Constraints

- Starts after WP37 (#293) and WP38 (#294) are on `main`. One branch from `main`, one PR to `main`.
- No change a rider can see, and no diff under `services/live`, `packages/ui/src/components` or `apps/web/src/islands` beyond import paths.
- A generated file that production reads must not change by a byte. Do not regenerate or commit `packages/data/generated/*`, `apps/web/public/places/stops.json` or `apps/web/src/map/data/*` in this PR.
- Node 26, pnpm 10.28. No new runtime dependency in `@caltrip/data`; no new dependency at all if avoidable.
- `core/registry.ts` and `core/sources.ts` use only erasable TypeScript (no `enum`, no `namespace`, no parameter properties) and import nothing at runtime, so `tools/map/*.mjs` can import them by relative path.
- Only `core/registry.ts` and `core/fares.ts` may reach an island. `core/sources.ts`, `core/read.ts`, `core/read-fares.ts`, `core/summary.ts` must never be imported from `packages/data/src/index.ts`, `network/index.ts` or anything under `apps/web/src`. Script sizes (`apps/web/scripts/script-size.mjs`) stay within 0.3 KB gzip of `main`'s and inside the budgets: 69 of 286 pages grew, each by 0.1 to 0.3 KB, which was measured on `pnpm build:e2e`. The home page has 1.4 KB of its 45 KB left.
- The Caltrain words (`nb`, `sb`, `express`, `limited`, `local`, `weekend`, `south-county`, zone numbers, "Caltrain Station") appear nowhere in `core/types.ts`, `core/read.ts`, `core/fares.ts`, `core/geo.ts`, `core/summary.ts`.
- A fare is never guessed: what the reader can't read is `{ kind: "none" }`, and `fareBetween` returns `undefined`.
- Synthetic fixtures live under `test/` only and say "synthetic" in the file's first comment.
- 511 allows 60 requests an hour for all devboxes together. This plan spends two, once, in Task 8. Never print a 511 URL or the key.
- No LA Metro entry. No bus system. No agency logo or wordmark.
- Commit per task, in order. Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **A feed with no parent stations** (every stop is `location_type` 0 with no `parent_station`, as light-rail feeds often are). Each such stop is its own `Stop`; two with the same name get distinct ids. Pinned in Task 5.
2. **A feed with `calendar_dates.txt` and no `calendar.txt`.** Calendars come out with seven `false` days, empty `start` and `end`, and the dates in `added`. Pinned in Task 5.
3. **Fares the reader doesn't understand** (rules by route with different prices, a non-USD currency, only Fares v2 files). The policy is `none`; nothing is priced. Pinned in Task 4.
4. **A `stop_times.txt` row naming a stop that isn't in `stops.txt`.** `readSystem` drops the row and says so in `notes`; it doesn't throw away the system. The Caltrain view turns any note into an error, as `parseGtfs` fails today. Pinned in Tasks 5 and 6.
5. **A `url` source that answers with something that isn't a zip** (an error page, a timeout). The loader throws naming the system, and leaves no cache file behind. Pinned in Task 3.

## File structure

| Path | Responsibility |
| --- | --- |
| `packages/data/src/core/types.ts` (new) | The model's types. Types only |
| `packages/data/src/core/registry.ts` (new) | Systems and regions: id, name, mode, default on, built or planned. Island-safe |
| `packages/data/src/core/sources.ts` (new) | Where each system's schedule comes from and how its routes are picked. Build tools only |
| `packages/data/src/core/fares.ts` (new) | `fareBetween`. Island-safe |
| `packages/data/src/core/read-fares.ts` (new) | `readFarePolicy`. Build tools only |
| `packages/data/src/gtfs/caltrain-fares.ts` (new) | `caltrainFares`: Caltrain's zone table as a policy |
| `packages/data/src/core/geo.ts` (new) | Length of a line and a point's distance along it |
| `packages/data/src/core/read.ts` (new) | `readSystem`: one agency's GTFS to a core system |
| `packages/data/src/core/summary.ts` (new) | `summarize`: what a read found, as lines of text |
| `packages/data/src/gtfs/tables.ts` (new) | `parseCsv`, `gtfsTime`, `slug`, `simplify`, `GtfsFiles`, moved out of `parse.ts` |
| `packages/data/src/gtfs/caltrain-view.ts` (new) | `caltrainSchedule`: a core system to today's `ScheduleData` |
| `packages/data/src/gtfs/parse.ts` | `parseGtfs` as the two steps; re-exports the helpers |
| `packages/data/src/gtfs/origin.ts`, `query.ts` | Fares through `fareBetween` |
| `packages/data/src/network/types.ts` | `Network*` as views; the three constants derived from the registry |
| `packages/data/scripts/fetch.mjs` (new) | Download a `Source` |
| `packages/data/scripts/gtfs.mjs` | Uses the registry and `fetch.mjs` |
| `packages/data/scripts/system.mjs` (new) | The dev command: read any system's feed and print the summary |
| `tools/map/lib/gtfs.mjs` | `feed()` takes a `Source` |
| `tools/map/lib/network.mjs`, `lib/paths.mjs` | Systems, order and the Bay box from the registry |
| `packages/data/test/fixtures/*.ts`, `test/golden/*`, `tools/map/test/golden/*` (new) | Fixtures and golden outputs |

---

### Task 1: Golden outputs, before anything changes

This is the PR's first commit. It touches no source file.

**Files:**
- Create: `packages/data/test/fixtures/caltrain-feed.ts`, `packages/data/test/golden.test.ts`, `packages/data/test/golden/caltrain-fixture.json`, `packages/data/test/golden/origin-fixture.json`
- Modify: `packages/data/test/parse.test.ts` (import the fixture instead of declaring it)
- Create: `tools/map/test/golden.test.mjs`, `tools/map/test/golden/network-fixture.json`, `tools/map/test/golden/stops-fixture.json`

**Interfaces:**
- Produces: `export const caltrainFeed: GtfsFiles` from `test/fixtures/caltrain-feed.ts` (the object now inline in `parse.test.ts` as `feed`, moved unchanged).

- [ ] **Step 1: Move the fixture.** Cut `feed` out of `parse.test.ts` into `test/fixtures/caltrain-feed.ts` as `caltrainFeed`; import it back. Run `pnpm --filter @caltrip/data test`; expected: all pass.

- [ ] **Step 2: Write `golden.test.ts`.**

```ts
const data = parseGtfs(caltrainFeed, { operator: "CT", fetchedAt: "" });
it("parseGtfs writes the same schedule", async () => {
  await expect(JSON.stringify(data, null, 2) + "\n").toMatchFileSnapshot("./golden/caltrain-fixture.json");
});
it("originFile writes the same files, fares included", async () => {
  const files = Object.fromEntries(data.stations.map((s) => [s.id, originFile(data, s.id)]));
  await expect(JSON.stringify(files, null, 2) + "\n").toMatchFileSnapshot("./golden/origin-fixture.json");
});
it("the schedule prices every pair the same", () => {
  const s = createSchedule(data);
  expect(data.stations.flatMap((a) => data.stations.map((b) => [a.id, b.id, s.fare(a.id, b.id)]))).toMatchSnapshot();
});
```

- [ ] **Step 3: Write `tools/map/test/golden.test.mjs`.** Build the zip and `opts` exactly as `build-network.test.mjs` does (`regional()`, the five invented Caltrain stations, `built: "2026-11-24T00:00:00Z"`), then:

```js
test("readNetwork writes the same network, timetables and notes", async (t) => {
  const built = await readNetwork(zip, opts);
  t.assert.fileSnapshot(built, join(here, "golden/network-fixture.json"));
});
test("searchStops writes the same list", async (t) => {
  const { network } = await readNetwork(zip, opts);
  t.assert.fileSnapshot(searchStops(network, BBOX), join(here, "golden/stops-fixture.json"));
});
```

- [ ] **Step 4: Record.** Run `pnpm --filter @caltrip/data test` once (Vitest writes the new snapshots), and `cd tools/map && node --test --test-update-snapshots test/golden.test.mjs`. Then run `pnpm --filter @caltrip/data check` and `pnpm --filter @caltrip/map-tools check`; expected: pass, with no snapshot written on the second run.

- [ ] **Step 5: Commit** as `data: golden outputs for the schedule, origin files and network, before the generic core`. Note the commit's sha; Task 8 compares real feeds against it.

From here on, a golden test failing means the refactor changed output. Never update a golden to make it pass.

---

### Task 2: The model's types and the registry

**Files:**
- Create: `packages/data/src/core/types.ts`, `packages/data/src/core/registry.ts`, `packages/data/test/registry.test.ts`
- Modify: `packages/data/src/network/types.ts`, `packages/data/package.json` (exports), `tools/map/lib/paths.mjs`

**Interfaces:**
- Produces, from `core/types.ts` (types only; `HHMM` and `ScheduleCalendar` are imported as types from `../types.ts`):

```ts
export type Mode = "rail" | "metro" | "tram" | "ferry" | "bus";
export type LngLat = [lon: number, lat: number];
export type StationRank = 0 | 1 | 2;
export interface Region { id: string; name: string; bbox: [west: number, south: number, east: number, north: number]; systems: string[] }
export interface System { id: string; name: string; mode: Mode; timezone: string; lines: Line[]; stops: Stop[]; patterns: { id: string; name: string }[]; fares: FarePolicy }
export interface Line {
  id: string; name: string; color: string;
  routes: { id: string; color: string; textColor: string }[];
  directions: [string, string]; routeIds: string[];
  shape: LngLat[]; lengthM: number; stops: { stop: string; alongM: number }[];
}
export interface Stop {
  id: string; name: string; lon: number; lat: number;
  rank?: StationRank;              // set by the network builder; a single feed read leaves it out
  fareZone?: string; stopIds: string[]; parentId?: string;
  platforms?: { id: string; name: string; fareZone?: string }[];
}
export interface Trip { id: string; line: string; direction: 0 | 1; label?: string; pattern?: string; routeId: string; shapeId?: string; calendar: string; stops: { stop: string; departs: HHMM; arrives?: HHMM }[] }
export type FarePolicy =
  | { kind: "none" }
  | { kind: "flat"; adult: number; reduced?: Record<string, number> }
  | { kind: "zones"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> }
  | { kind: "pairs"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> };
export interface CoreFare { amount: number; currency: "USD"; provenance: "schedule"; zones?: number }
export interface SystemFeed {
  system: System; trips: Trip[];
  calendars: Record<string, ScheduleCalendar>;
  shapes: Record<string, LngLat[]>;
  agency: string;
  feed: { version: string; start: string; end: string; publisher: string };
  notes: string[];
}
```

`rank` is optional here where the spec's sketch has it required: only the regional reader can rank, and `NetworkStation` keeps it required.

- Produces, from `core/registry.ts`:

```ts
export interface SystemEntry { id: string; name: string; mode: Mode; defaultOn: boolean }
export const BUILT_SYSTEMS = [ /* the six, in today's order */ ] as const satisfies readonly SystemEntry[];
export const PLANNED_SYSTEMS = [ /* five */ ] as const satisfies readonly SystemEntry[];
export const REGIONS: readonly Region[];
export function systemEntry(id: string): SystemEntry | undefined;   // built or planned
export function regionById(id: string): Region | undefined;
```

Values:

| id | name | mode | defaultOn | |
| --- | --- | --- | --- | --- |
| `caltrain` | Caltrain | rail | true | built |
| `bart` | BART | metro | true | built |
| `vta` | VTA light rail | tram | true | built |
| `muni` | Muni Metro | tram | true | built |
| `ferry` | Ferries | ferry | false | built |
| `rail` | Regional rail | rail | false | built |
| `metrolink` | Metrolink | rail | true | planned |
| `trolley` | San Diego Trolley | tram | true | planned |
| `coaster` | Coaster | rail | true | planned |
| `sprinter` | Sprinter | rail | true | planned |
| `sacrt` | SacRT light rail | tram | true | planned |

| region | name | bbox (west, south, east, north) | systems |
| --- | --- | --- | --- |
| `bay` | Bay Area | `[-123.1, 36.9, -121.2, 38.3]` | the six built |
| `la` | Los Angeles | `[-119.4, 33.1, -116.9, 34.8]` | `metrolink` |
| `sd` | San Diego | `[-117.45, 32.5, -116.85, 33.3]` | `trolley`, `coaster`, `sprinter`, `metrolink` |
| `sac` | Sacramento | `[-121.65, 38.4, -121.05, 38.75]` | `sacrt` |

The three new boxes are starting values, to be tuned by the package that first draws each region; say so in a comment.

- [ ] **Step 1: Write `registry.test.ts`.**

```ts
it("keeps the six built systems, in order, with their names and defaults", () => {
  expect(BUILT_SYSTEMS.map((s) => s.id)).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
  expect(BUILT_SYSTEMS.filter((s) => !s.defaultOn).map((s) => s.id)).toEqual(["ferry", "rail"]);
});
it("has no system twice and no region naming a system it doesn't know", () => { /* ids unique across built and planned; every REGIONS[].systems id resolves with systemEntry */ });
it("lets a system sit in two regions", () => {
  expect(REGIONS.filter((r) => r.systems.includes("metrolink")).map((r) => r.id)).toEqual(["la", "sd"]);
});
it("registers no LA Metro and no bus system", () => { /* no id "lametro"/"metro"; no entry with mode "bus" */ });
it("keeps the Bay's box", () => expect(regionById("bay")!.bbox).toEqual([-123.1, 36.9, -121.2, 38.3]));
```

- [ ] **Step 2:** Run `pnpm --filter @caltrip/data test registry`; expected: FAIL, module not found.
- [ ] **Step 3:** Write `core/types.ts` and `core/registry.ts`.
- [ ] **Step 4: Derive the network constants.** In `network/types.ts`: `SystemId = (typeof BUILT_SYSTEMS)[number]["id"]`; `SYSTEMS`, `SYSTEM_NAME`, `SYSTEM_DEFAULT_ON` built from `BUILT_SYSTEMS` with the same exported names and types; `LngLat` and `StationRank` re-exported from `core/types.ts`. Add `"./core": "./src/core/registry.ts"` to `package.json` exports.
- [ ] **Step 5:** In `tools/map/lib/paths.mjs`, `BAY_BBOX` becomes the `bay` region's `bbox`, imported from `../../../packages/data/src/core/registry.ts`. `BBOX` (the corridor) stays as it is.
- [ ] **Step 6:** Run `pnpm check`; expected: pass, `network.test.ts` and `tools/map/test/bay-box.test.mjs` unchanged and green, goldens green.
- [ ] **Step 7: Commit** as `data: the core model's types and a registry of systems and regions`.

---

### Task 3: Sources, and loaders that take one

**Files:**
- Create: `packages/data/src/core/sources.ts`, `packages/data/scripts/fetch.mjs`, `packages/data/test/sources.test.ts`, `tools/map/test/feed.test.mjs`
- Modify: `tools/map/lib/gtfs.mjs`, `tools/map/lib/network.mjs`, `packages/data/scripts/gtfs.mjs`

**Interfaces:**
- Produces, from `core/sources.ts`:

```ts
export type Source =
  | { kind: "511"; feed: string; operators: string[] }
  | { kind: "url"; url: string };
export interface SystemSource {
  system: string;                 // a registry id
  source: Source;
  routeTypes: string[];
  shortNames?: string[];
  skip?: RegExp;
  groupBy?: "color" | "system";   // "color" is the regional reader's; readSystem honours "system" only
  name?: "long";
  timetable?: boolean;
}
export const SOURCES: readonly SystemSource[];
export function sourceOf(system: string): SystemSource | undefined;
```

Built entries carry today's values from `tools/map/lib/network.mjs` unchanged, with `source: { kind: "511", feed: "RG", operators }`. Caltrain's is `{ system: "caltrain", source: { kind: "511", feed: "CT", operators: ["CT"] }, routeTypes: ["2"], groupBy: "system" }`.

Planned entries (rail types `["2", "100", "102", "106"]`, tram types `["0", "900"]`):

| system | url | routeTypes |
| --- | --- | --- |
| `metrolink` | `https://metrolinktrains.com/globalassets/about/gtfs/gtfs.zip` | rail |
| `trolley` | `https://www.sdmts.com/google_transit_files/google_transit.zip` | tram |
| `coaster` | `https://lfportal.nctd.org/staticGTFS/google_transit.zip` | rail |
| `sprinter` | same NCTD url | rail and tram |
| `sacrt` | `https://iportal.sacrt.com/gtfs/srtd/google_transit.zip` | tram |

The first three URLs answered 200 with a zip content type on 2027-01-01; SacRT's timed out and is unconfirmed. Task 8 reads each feed and corrects a URL or a route filter that is wrong; Coaster and Sprinter share one feed and will need `shortNames` or `skip` once the real route names are seen.

- Produces: `feed(source: Source | string, name?: string): Promise<string>` in `tools/map/lib/gtfs.mjs` (path to a cached zip). A string is a 511 download by that id, exactly as today, so `feed("CT")` and `feed("RG")` in the builders don't change. `name` is the cache file's stem and the `--gtfs-<name>=` flag, lower-cased; it defaults to a 511 source's `feed` and is required for a `url` source. `bartFeed()` stays, implemented as `feed({ kind: "url", url: BART_GTFS_URL }, "BART")`.
- Produces: `fetchFeed(source: Source, label: string): Promise<Uint8Array>` in `packages/data/scripts/fetch.mjs`. Reads `TRANSIT_511_API_KEY` as `gtfs.mjs` does today; throws `"<label>: HTTP <status>"` or `"<label>: the response is not a zip archive"`; never includes a URL in an error for a 511 source.

- [ ] **Step 1: Write `sources.test.ts`.**

```ts
it("has exactly one source for every registered system", () => { /* SOURCES systems == BUILT + PLANNED ids, as sets, no repeats */ });
it("reads every built Bay system from 511, and no planned one", () => { /* built → kind "511"; planned → kind "url" with an https url */ });
it("keeps the regional reader's picks", () => {
  expect(sourceOf("muni")).toMatchObject({ routeTypes: ["0", "900"], shortNames: ["J", "K", "L", "M", "N", "T"] });
  expect(sourceOf("bart")).toMatchObject({ groupBy: "color", source: { feed: "RG", operators: ["BA"] } });
  expect(sourceOf("ferry")).toMatchObject({ timetable: true, name: "long", source: { operators: ["SB", "GF"] } });
  expect(sourceOf("vta")!.skip!.test("Event-Green")).toBe(true);
});
```

- [ ] **Step 2: Write `tools/map/test/feed.test.mjs`** against a local `node:http` server (no outside network), with `CACHE` pointed at a temp dir by whatever seam `lib/gtfs.mjs` needs (an optional third argument `{ cacheDir }` is fine):

```js
test("a url source is downloaded once and cached", ...)          // second call makes no request
test("a url source that answers HTML throws and leaves no file", ...)   // message includes the name; cache dir has no .zip and no .part
test("a url source that answers 503 throws with the status", ...)
test("--gtfs-<name>=<path> wins over any download", ...)
```

- [ ] **Step 3:** Run both; expected: FAIL.
- [ ] **Step 4:** Write `core/sources.ts`; generalise `feed()`; write `fetch.mjs`.
- [ ] **Step 5: Move the regional reader onto the registry.** In `tools/map/lib/network.mjs` delete `SOURCES`, `SYSTEM_ORDER` and the `CALTRAIN` object. The reader's sources are the `SOURCES` entries whose system is built, isn't `caltrain`, and whose source is `{ kind: "511", feed: "RG" }`, in registry order; each system's `operators` in the output is its source's list; the order of systems and of `interchanges` values is `BUILT_SYSTEMS`' order; Caltrain's operators come from its entry. Caltrain's line colour `#15171c` stays as a named constant there. `build-network.mjs` is not edited.
- [ ] **Step 6:** In `packages/data/scripts/gtfs.mjs`, drop `OPERATORS`; the script builds the `caltrain` entry, fetches with `fetchFeed`, and keeps `--operator` working (anything but `CT` exits 1 with today's message). Its output path and `stringify` don't change.
- [ ] **Step 7:** Run `pnpm check`; expected: pass, goldens green.
- [ ] **Step 8: Commit** as `data, map tools: every system's source in one table; loaders take a 511 or a url source`.

---

### Task 4: Fares as a policy

**Files:**
- Create: `packages/data/src/core/fares.ts`, `packages/data/src/gtfs/caltrain-fares.ts`, `packages/data/test/fares.test.ts`
- Modify: `packages/data/src/gtfs/origin.ts:38-42`, `packages/data/src/gtfs/query.ts:196-201`

**Interfaces:**
- Consumes: `FarePolicy`, `CoreFare` (Task 2); `GtfsFiles`, `parseCsv` (today in `gtfs/parse.ts`; Task 5 moves them, imports follow).
- Produces:

```ts
export interface FareEnd { id: string; fareZone?: string }
export function readFarePolicy(files: GtfsFiles): FarePolicy;
export function fareBetween(policy: FarePolicy, from: FareEnd, to: FareEnd, rider?: string): CoreFare | undefined;
// gtfs/caltrain-fares.ts (not in core: it is Caltrain's)
export function caltrainFares(data: Pick<ScheduleData, "fares" | "reducedFares">): FarePolicy;   // { kind: "zones", adult: data.fares, reduced: data.reducedFares }
```

`readFarePolicy` reads GTFS fares v1 only, in this order:
1. No `fare_attributes.txt`, or any row whose `currency_type` isn't `USD`: `none`.
2. At least one `fare_rules.txt` row has both `origin_id` and `destination_id`: `zones`. Walk `fare_attributes.txt` in file order; for each fare, every such rule of it sets `adult["<origin_id>-<destination_id>"]` to its price, a later fare overwriting an earlier one. Rules without both ids are ignored. (This is what `parse.ts:288-297` does today, with feed zone ids in place of zone numbers.)
3. No rules at all and exactly one fare: `flat`.
4. Anything else: `none`.

`fareBetween`: `flat` prices any two ends; `zones` looks up `"<from.fareZone>-<to.fareZone>"` and is `undefined` when either zone is missing; `pairs` looks up `"<from.id>-<to.id>"`; `none` is `undefined`. With `rider`, it reads that rider's table in `reduced` and is `undefined` when the rider or the key isn't there. It never sets `zones` on the result.

- [ ] **Step 1: Write `fares.test.ts`** (feeds are inline, labelled synthetic):

```ts
it("reads zone rules as a zones policy keyed by the feed's zone ids", () => {
  expect(readFarePolicy(caltrainFeed)).toEqual({ kind: "zones", adult: { "10-10": 4, "20-20": 4, "10-20": 6.25, "20-10": 6.25 } });
});
it("reads one fare and no rules as flat", () => expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\nf,2.50,USD\n" })).toEqual({ kind: "flat", adult: 2.5 }));
it("prices nothing when there is no fare table", () => expect(readFarePolicy({})).toEqual({ kind: "none" }));
it("prices nothing when rules are by route only", ...);        // two fares, fare_rules with route_id only → none
it("prices nothing in another currency", ...);                  // currency_type MXN → none
it("prices nothing from Fares v2 files alone", ...);            // fare_products.txt + fare_leg_rules.txt, no fare_attributes → none
it("ignores route-only rows beside zoned ones", ...);           // zones policy from the zoned rows
it("fareBetween prices flat, zones and pairs, and refuses the rest", () => {
  expect(fareBetween({ kind: "flat", adult: 2.5 }, { id: "a" }, { id: "b" })).toEqual({ amount: 2.5, currency: "USD", provenance: "schedule" });
  expect(fareBetween({ kind: "zones", adult: { "1-2": 6.25 } }, { id: "a", fareZone: "1" }, { id: "b", fareZone: "2" })?.amount).toBe(6.25);
  expect(fareBetween({ kind: "zones", adult: { "1-2": 6.25 } }, { id: "a" }, { id: "b", fareZone: "2" })).toBeUndefined();
  expect(fareBetween({ kind: "pairs", adult: { "a-b": 3 } }, { id: "a" }, { id: "b" })?.amount).toBe(3);
  expect(fareBetween({ kind: "none" }, { id: "a" }, { id: "b" })).toBeUndefined();
  expect(fareBetween({ kind: "flat", adult: 2.5, reduced: { Youth: 1 } }, { id: "a" }, { id: "b" }, "Youth")?.amount).toBe(1);
  expect(fareBetween({ kind: "flat", adult: 2.5 }, { id: "a" }, { id: "b" }, "Youth")).toBeUndefined();
});
```

- [ ] **Step 2:** Run `pnpm --filter @caltrip/data test fares`; expected: FAIL.
- [ ] **Step 3:** Write `core/fares.ts` and `gtfs/caltrain-fares.ts`.
- [ ] **Step 4: Route Caltrain's lookups through it.** `origin.ts` fills `fares` with `fareBetween(caltrainFares(data), { id, fareZone: String(origin.zone) }, { id: s.id, fareZone: String(s.zone) })?.amount`, still skipping the station itself and undefined amounts. `query.ts`'s `fare()` does the same lookup, adds `zones: Math.abs(a - b) + 1`, and throws today's message when there is no amount. `Fare` in `types.ts` is not changed.
- [ ] **Step 5:** Run `pnpm --filter @caltrip/data check`; expected: pass, all three goldens green.
- [ ] **Step 6: Commit** as `data: fares as a policy per system, priced by one function`.

---

### Task 5: `readSystem`, the single-agency reader

**Files:**
- Create: `packages/data/src/gtfs/tables.ts`, `packages/data/src/core/geo.ts`, `packages/data/src/core/read.ts`, `packages/data/test/fixtures/synthetic-commuter.ts`, `packages/data/test/fixtures/synthetic-lightrail.ts`, `packages/data/test/read.test.ts`, `packages/data/test/core-words.test.ts`
- Modify: `packages/data/src/gtfs/parse.ts` (helpers move to `tables.ts`; re-export them so `parse.test.ts` and `scripts/gtfs.mjs` keep their imports)

**Interfaces:**
- Consumes: the model (Task 2), `SystemSource` (Task 3), `readFarePolicy` (Task 4).
- Produces:

```ts
// gtfs/tables.ts
export type GtfsFiles = Record<string, string | undefined>;
export function parseCsv(text: string): Record<string, string>[];
export function gtfsTime(t: string): string;
export function slug(name: string): string;
export function simplify(points: [number, number][], tolerance: number): [number, number][];
export function required(files: GtfsFiles, name: string): Record<string, string>[];   // throws `GTFS feed is missing <name>`
export function optional(files: GtfsFiles, name: string): Record<string, string>[];

// core/geo.ts
export function lengthM(line: LngLat[]): number;                 // whole metres
export function alongM(line: LngLat[], point: LngLat): number;   // whole metres to the nearest point on the line, 0..lengthM

// core/read.ts
export interface ReadOptions { shapeTolerance?: number }         // metres, default 4
export function readSystem(files: GtfsFiles, entry: SystemEntry, source: Pick<SystemSource, "routeTypes" | "shortNames" | "skip" | "groupBy" | "name">, opts?: ReadOptions): SystemFeed;
```

What `readSystem` decides (nothing here may name an agency):

- **Routes** kept: `route_type` in `source.routeTypes`, `route_short_name` in `shortNames` when given, and not matching `skip` on the short name or, when empty, the long name. Routes are taken in `routes.txt` order.
- **Patterns:** one per kept route: `{ id: route_id, name: route_short_name || route_long_name || route_id }` (long name first when `source.name === "long"`).
- **Lines:** one per kept route, `id` `"<entry.id>:<slug(name)>"`; or, with `groupBy: "system"`, one line whose `id` is `entry.id`, `name` is `entry.name` and `color` is `""`. `routes` holds each route's `{ id, color, textColor }` with `#rrggbb` lower case, `#000000` and `#ffffff` where the feed gives none. A one-route line's `color` is that route's published colour or `""`. `routeIds` is the ids.
- **Stops:** a `location_type` 1 row is a stop, with its `location_type` 0 or empty children as `platforms` and all their ids plus its own in `stopIds`, sorted. A `location_type` 0 or empty row with no `parent_station` is a stop by itself. Only stops a kept trip serves are kept. `id` is `"<entry.id>:<slug(stop_name)>"`; when two stops share that, each gets `-<slug(stop_id)>` appended. `fareZone` is the one `zone_id` its platforms share, else its own `zone_id`, else absent. Coordinates to 6 decimals. Stops sorted by id.
- **Trips:** every trip of a kept route, in `trips.txt` order. `direction` is 1 when `direction_id` is `"1"`, else 0. `label` is `trip_short_name` when it isn't empty. `pattern` and `routeId` are the route id. Stop times in `stop_sequence` order, `departs` from `departure_time || arrival_time`, `arrives` only when it differs. A stop time whose stop isn't in `stops.txt` is dropped and noted as `"trip <id>: unknown stop <stop_id>"`. A trip left with fewer than two stops is dropped and noted.
- **Directions:** for each of 0 and 1, the most common `trip_headsign` among the line's trips that way; failing that the name of the last stop of its longest trip; `""` when it has no trips that way. Ties go to the first in code-unit order.
- **A line's shape and stops:** the longest shape among the line's direction-0 trips (direction 1 when there are none), simplified to `SIMPLIFY_METRES = 15` and rounded to 5 decimals; a line with no shape is drawn stop to stop along its longest trip. `lengthM` from `core/geo.ts`. Every stop the line's trips serve is placed with `alongM` and the list is sorted by it, then by id. A trip whose stop order disagrees with the line's is noted as `"line <id>: trip <id> runs against the line's stop order"` (a loop or a branch the nearest-point rule can't order; the regional reader's first-pass rule is not copied here).
- **Calendars and shapes:** exactly what `parse.ts:251-281` does today, moved here, including `calendar_attributes.txt` descriptions and `opts.shapeTolerance`.
- **`feed`, `agency`, `timezone`:** from `feed_info.txt` and the first `agency.txt` row, with today's fallbacks (`""`, `entry.name`, `"America/Los_Angeles"`).
- **`fares`:** `readFarePolicy(files)`.

- [ ] **Step 1: Write the two synthetic fixtures.** Each file's first comment says it is synthetic and for tests only. `synthetic-commuter.ts`: one agency, one route (type 2), four parent stations with two platforms each in three fare zones, numbered trips both ways on a weekday calendar, a shape, zone fares. `synthetic-lightrail.ts`: two routes (type 0) that share three of their five stops, no parent stations, two stops named alike, no `trip_short_name`, `trip_headsign` "Downtown" and "Harbor", `calendar_dates.txt` only, one flat fare, one stop time naming a stop that doesn't exist.

- [ ] **Step 2: Write `read.test.ts`.** Assertions, on those fixtures:

```ts
// commuter
expect(feed.system.lines).toHaveLength(1);
expect(feed.system.stops.map((s) => s.platforms?.length)).toEqual([2, 2, 2, 2]);
expect(feed.trips.every((t) => t.label && /^\d+$/.test(t.label))).toBe(true);
expect(feed.system.fares.kind).toBe("zones");
expect(new Set(feed.system.stops.map((s) => s.fareZone)).size).toBe(3);
const along = feed.system.lines[0]!.stops.map((s) => s.alongM);
expect(along).toEqual([...along].sort((a, b) => a - b));
expect(Math.max(...along)).toBeLessThanOrEqual(feed.system.lines[0]!.lengthM);
expect(feed.notes).toEqual([]);

// light rail
expect(feed.system.lines.map((l) => l.directions)).toEqual([["Downtown", "Harbor"], ["Downtown", "Harbor"]]);
expect(feed.system.stops.every((s) => !s.platforms && !s.parentId)).toBe(true);
expect(new Set(feed.system.stops.map((s) => s.id)).size).toBe(feed.system.stops.length);   // the two named alike differ
expect(feed.trips.every((t) => t.label === undefined)).toBe(true);
expect(feed.system.fares).toEqual({ kind: "flat", adult: /* the fixture's */ });
expect(Object.values(feed.calendars).every((c) => c.days.every((d) => !d) && c.start === "" && c.added.length > 0)).toBe(true);
expect(feed.notes).toEqual([expect.stringMatching(/^trip .+: unknown stop /)]);
expect(feed.system.patterns).toHaveLength(2);

// both
it("groups every route into one line when asked", ...);          // groupBy "system" → one line, id === entry.id, routes.length === routes kept
it("treats a missing direction_id as direction 0", ...);
it("leaves out routes the source doesn't pick", ...);             // routeTypes ["2"] on the light-rail feed → no lines, no trips, no stops
it("is the same whatever order the feed's rows come in", ...);    // reverse stops.txt and stop_times.txt body rows → deep-equal system (trips compared as a set by id)
it("refuses a feed without stop times", ...);                      // /stop_times/
```

`core/geo.ts` gets three direct tests: a straight two-point line's length within 1 m of the known distance; `alongM` of its midpoint is half; a point beyond the end clamps to `lengthM`.

- [ ] **Step 3: Write `core-words.test.ts`:** reads `core/types.ts`, `core/read.ts`, `core/fares.ts`, `core/geo.ts` (and `core/summary.ts` once Task 8 adds it) as text and asserts none matches `/caltrain|\bnb\b|\bsb\b|express|limited|south-county/i`.

- [ ] **Step 4:** Run `pnpm --filter @caltrip/data test read core-words`; expected: FAIL.
- [ ] **Step 5:** Move the helpers to `gtfs/tables.ts`; write `core/geo.ts` and `core/read.ts`.
- [ ] **Step 6:** Run `pnpm --filter @caltrip/data check`; expected: pass, goldens green (`parseGtfs` is not yet using `readSystem`).
- [ ] **Step 7: Commit** as `data: readSystem reads any one agency's GTFS into the core`.

---

### Task 6: Caltrain's schedule through the core

**Files:**
- Create: `packages/data/src/gtfs/caltrain-view.ts`, `packages/data/test/caltrain-view.test.ts`
- Modify: `packages/data/src/gtfs/parse.ts`

**Interfaces:**
- Consumes: `readSystem`, `SystemFeed`, `sourceOf("caltrain")`, `systemEntry("caltrain")`.
- Produces:

```ts
// gtfs/caltrain-view.ts
export function caltrainSchedule(read: SystemFeed, files: GtfsFiles, opts: ParseOptions): ScheduleData;
// gtfs/parse.ts, unchanged signature
export function parseGtfs(files: GtfsFiles, opts: ParseOptions): ScheduleData;
```

`parseGtfs` is `caltrainSchedule(readSystem(files, systemEntry("caltrain")!, sourceOf("caltrain")!, { shapeTolerance: opts.shapeTolerance }), files, opts)`. `parse.ts` may import `core/sources.ts`; it is build-time code and `packages/data/src/index.ts` doesn't export it. Confirm that with the import test in Step 1.

The view owns, and nothing else does:

| Today in `parse.ts` | In the view, from |
| --- | --- |
| `ROUTE_SERVICE`, "Unknown Caltrain route" | `system.patterns` ids and names |
| `number` from the digits of `trip_short_name \|\| trip_id` | `trip.label ?? trip.id` |
| `direction_id === "1" ? "sb" : "nb"` | `trip.direction` |
| `stationName`, `SHORT`, the station's slug id | `stop.name` |
| zone number from "Zone 3-…" | `stop.platforms[].fareZone` and `farezone_attributes.txt` from `files`; the "has N fare zones across its platforms" error stays |
| `platforms` by "Northbound"/"Southbound" | `stop.platforms[].name` |
| `gtfsId` | `stop.parentId` |
| elevators | `files["stops.txt"]`, `location_type` 2 rows |
| `express` | trips whose pattern maps to `express` |
| north-to-south order | `orderStations`, moved here |
| train sort (first departure, then number) | as today |
| `routes[]` | `system.lines[0].routes` plus the service |
| `fares` | `system.fares` (zones, feed ids) rekeyed to zone numbers; pairs whose zone has no number are skipped, as today |
| `reducedFares` | `rider_categories.txt` and `fare_rider_categories.txt` from `files`, as today |
| `calendars`, `shapes`, `feed`, `agency`, `timezone` | straight from `read` |

Any entry in `read.notes` makes the view throw it (today's `Trip … stops at unknown stop …` keeps failing the build).

- [ ] **Step 1: Write `caltrain-view.test.ts`.**

```ts
it("fails on anything the reader had to drop", () => {
  const bad = { ...caltrainFeed, "stop_times.txt": caltrainFeed["stop_times.txt"] + "\n501,6:30:00,6:30:00,nowhere,3" };
  expect(() => parseGtfs(bad, { operator: "CT" })).toThrow(/unknown stop nowhere/);
});
it("fails on a route it has no service for", ...);                 // add a route "Baby Bullet" → /Unknown Caltrain route/
it("fails when a station's platforms are in two fare zones", ...);
it("keeps the core out of the app's entry points", async () => {
  // read src/index.ts and src/network/index.ts as text: neither imports core/sources, core/read, core/read-fares or core/summary
});
```

The golden tests from Task 1 and every assertion in `parse.test.ts` are this task's main tests and must pass untouched.

- [ ] **Step 2:** Run `pnpm --filter @caltrip/data test caltrain-view`; expected: FAIL.
- [ ] **Step 3:** Write the view; reduce `parseGtfs` to the two calls; delete what moved from `parse.ts`.
- [ ] **Step 4:** Run `pnpm --filter @caltrip/data check`; expected: pass. If `golden/caltrain-fixture.json` differs, the refactor is wrong: fix the code, never the golden.
- [ ] **Step 5: Commit** as `data: Caltrain's schedule is a view of the core; parseGtfs is readSystem then the view`.

---

### Task 7: The network's types as views of the core

**Files:**
- Modify: `packages/data/src/network/types.ts`, `packages/data/test/network.test.ts`

**Interfaces:**
- Produces, same exported names, same JSON:

```ts
export type NetworkLine = Omit<Line, "stops" | "routes" | "directions"> & { stops: { station: string; alongM: number }[] };
export type NetworkStation = Pick<Stop, "id" | "name" | "lon" | "lat" | "stopIds"> & { rank: StationRank };
export interface NetworkSystem { id: SystemId; operators: string[]; lines: NetworkLine[]; stations: NetworkStation[] }
export type NetworkTrip = Pick<Trip, "id" | "line"> & { system: SystemId; days: ("weekday" | "saturday" | "sunday")[]; stops: [station: string, time: string][] };
```

`Network` and `NetworkTimetables` are unchanged. Keep every doc comment that is there now.

- [ ] **Step 1:** Add to `network.test.ts`:

```ts
it("the committed files still fit the types, key for key", () => {
  const n = network as unknown as Network;
  expect(Object.keys(n.systems[1]!.lines[0]!).sort()).toEqual(["color", "id", "lengthM", "name", "routeIds", "shape", "stops"]);
  expect(Object.keys(n.systems[1]!.stations[0]!).sort()).toEqual(["id", "lat", "lon", "name", "rank", "stopIds"]);
});
```

and a compile-time check with Vitest's `expectTypeOf` that `NetworkLine` has no `routes` or `directions` key and `NetworkStation["rank"]` is not optional.

- [ ] **Step 2:** Change the types.
- [ ] **Step 3:** Run `pnpm check` (every package type-checks against the new views, `apps/web` included); expected: pass with no edit outside `packages/data`. A type error in `apps/web` means a view drifted from today's shape: fix the view.
- [ ] **Step 4: Commit** as `data: the network's types are views of the core`.

---

### Task 8: The summary command, real feeds, docs, verify

Step 4 was not run in the building session: it needs the 511 key, which that session did not have. It is left for the owner (`docs/handoff/generic-core.md`).

**Files:**
- Create: `packages/data/src/core/summary.ts`, `packages/data/scripts/system.mjs`, `packages/data/test/summary.test.ts`, `docs/handoff/generic-core.md`
- Modify: `packages/data/package.json` (script `"system": "node scripts/system.mjs"`), `packages/data/src/core/sources.ts` (corrections from the real reads), `docs/data.md`, `packages/data/README.md`, `packages/data/test/core-words.test.ts` (add `summary.ts`)

**Interfaces:**
- Produces: `summarize(read: SystemFeed): string[]`: one line each for the system (id, name, mode, timezone, feed version and dates), every line (id, name, stops, length in km, its two directions), totals (stops, stops with platforms, trips, trips with a label, patterns, calendars), the fare policy (kind, how many prices), and then every note, or `"nothing skipped"`.
- Produces: `pnpm --filter @caltrip/data system -- --system <id> [--zip <path>]`. With `--zip` it reads that file; without, it downloads the entry's source with `fetchFeed`. It writes nothing to the repo. An unknown id exits 1 listing the known ones.

- [ ] **Step 1: Write `summary.test.ts`:** on both synthetic fixtures, the output names every line id, ends with `"nothing skipped"` for the commuter feed, and for the light-rail feed includes its one note verbatim and the text `flat`.
- [ ] **Step 2:** Run it; expected: FAIL. Write `summary.ts` and `system.mjs`. Run again; expected: PASS.
- [ ] **Step 3: Read the four real feeds.** `pnpm --filter @caltrip/data system -- --system metrolink`, then `trolley`, `coaster`, `sprinter`, `sacrt`. Keep each output. Correct `sources.ts` where a URL is wrong or a filter picks the wrong routes (Coaster and Sprinter share NCTD's feed; tell them apart by the route names the summary shows). If SacRT's URL doesn't answer, find the current one on SacRT's Transit Data Portal; if none works, leave the entry's URL as found and say so in the handoff. A feed `readSystem` can't read is a finding for the handoff, not a reason to special-case that agency in `core/`. Commit no downloaded file.
- [ ] **Step 4: Same bytes on real feeds** (two 511 requests, once). Get the three zips into `tools/map/.cache/gtfs/`:

```bash
pnpm --filter @caltrip/map-tools corridor     # downloads CT-<day>.zip
pnpm --filter @caltrip/map-tools network      # downloads RG-<day>.zip and BART-<day>.zip
git checkout -- packages/data/generated apps/web/public/places apps/web/src/map/data
git worktree add /tmp/caltrip-before <Task 1's sha>
(cd /tmp/caltrip-before && pnpm install --frozen-lockfile)
```

Then, once in this tree and once in `/tmp/caltrip-before`, with the same absolute zip paths and the same `<day>`:

```bash
pnpm --filter @caltrip/data gtfs -- --zip <CT zip>
pnpm --filter @caltrip/map-tools network -- --gtfs-rg=<RG zip> --gtfs-bart=<BART zip> --today=<day> --out=<a folder per tree>
pnpm --filter @caltrip/web build
```

Compare: the two `packages/data/generated/caltrain.json` (differing only in `fetchedAt`), the two `--out` folders with `diff -r`, and `apps/web/dist/schedule` plus `apps/web/dist/map/*.json` with `diff -r`. Expected: no difference. Put the commands and their results in the handoff. Then `git checkout -- packages/data/generated` in this tree and `git worktree remove /tmp/caltrip-before`; nothing generated is committed.

- [ ] **Step 5: The registry is the only list.** `grep -nE "SOURCES = \[|SYSTEM_ORDER|OPERATORS = |\"(BA|SC|SF|SB|GF|CE|AM)\"" packages/data/src packages/data/scripts tools/map/lib -r` finds matches only in `core/sources.ts`, comments, and the exempt special cases the spec's Acceptance 5 names.
- [ ] **Step 6: Docs.** `docs/data.md`: a "Core" section (the model, the registry and regions, sources, the two readers and why there are two, the Caltrain view, the fare policy and its four kinds, the `system` command) and the Types and Network sections updated to point at it. `packages/data/README.md`: the package shape, the new command, and the corrected `gtfs -- --zip <path>` form (the `=` form is ignored and spends a 511 request). `docs/handoff/generic-core.md` from `docs/handoff/TEMPLATE.md`, with the five summaries, the same-bytes results, every finding from Step 3, and what is illustrative (the synthetic fixtures; the three new region boxes are starting values).
- [ ] **Step 7:** Run `pnpm verify`; expected: green, and script sizes as the Global Constraints allow (`pnpm --filter @caltrip/web exec node scripts/script-size.mjs` before and after). `git diff --stat main -- services/live packages/ui/src/components apps/web/src/islands` shows nothing.
- [ ] **Step 8: Commit** as `data: a command that reads any system's feed; docs and handoff for the generic core`, then open the PR to `main` with `.github/pull_request_template.md` filled in. It adds no workflow; nothing for the owner to run after merging.
