# Map M6: Traffic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A switch on the map shows which freeways and highways are slower than usual, cars only, under every transit line.

**Architecture:** The live service fetches TomTom's vector flow tiles for the Bay on a timer, keeps motorways and major roads slower than free flow, and serves the result as one small GeoJSON file at `/traffic`. The page asks for that file only while the layer is on and draws it beneath M3's transit layers. The TomTom key lives on the server; no rider's browser talks to TomTom, and the bill doesn't grow with riders.

**Tech Stack:** Go (`services/live`, with `github.com/paulmach/orb` for vector tiles), TypeScript, MapLibre GL JS layers, kit tokens, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Traffic, Open checks. Mockups: `docs/design/map-rework/shots/03-bay-traffic.jpg`, `04-peninsula-traffic.jpg`. TomTom's reference: <https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/traffic-flow/vector-flow-tiles> (read it before Task 2; where it and this plan disagree about a name, it wins and the handoff records the difference).

## Global Constraints

- **This package starts only after Task 1's two confirmations are written on the issue.** If either fails as described there, stop.
- The key is the Fly secret `TOMTOM_API_KEY`, set by the owner. It is never committed, printed, logged, sent to Sentry, put in `/healthz`, or sent to a browser. Go's HTTP errors carry the request URL: every error from this code is stripped of its query string before it goes anywhere.
- **Only roads slower than usual are drawn**, in four steps (start values): **1** under 75% of free-flow speed, **2** under 50%, **3** under 25%, **4** closed. Roads at 75% or better are not in the file.
- Only motorways, international roads and major roads (TomTom `roadTypes` 0, 1, 2).
- **Budget (start values):** 25 tiles every **3 minutes** is 12,000 a day; a daily cap of **13,000** stops fetching before the allowance is spent. Nothing fetches while nobody has asked for the file in the last 15 minutes.
- The layer sits **under every transit layer**; no transit line is dimmed or hidden for it.
- **Off at first.** When on, the sheet says where it is from and how old, and TomTom's attribution shows beside OpenStreetMap's.
- The ramp runs from amber to oxblood and stays away from `signal`. Width grows with slowness as well as colour, and the key names each step in words.
- In replay mode (a devbox with no keys) the file is a small committed sample, labelled illustrative. It is drawn by hand from OpenStreetMap road geometry: TomTom's data is never committed to the repository.
- The map page's first script stays at or under 70 KB gzip; this package's code is in the lazy chunk.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **The key in an error.** A timeout or refusal from TomTom produces an error whose text holds the full URL. It reaches the log, Sentry and `/healthz` without the key. Pinned in Task 2.
2. **Some tiles fail mid-refresh** (a 429, a timeout on tile 17 of 25). The last complete file keeps being served with its true age; a half-fetched Bay is never published. Pinned in Task 3.
3. **A road crossing a tile edge.** It is drawn once and without a gap, not doubled where tile margins overlap. Pinned in Tasks 2 and 3.
4. **The service restarts several times in a day.** The cap still holds: on start the day's spend is assumed, not zero. Pinned in Task 3.
5. **The layer is on and the service can't be reached, or answers 503.** The row says traffic isn't available; the switch still works; the rest of the map is untouched; nothing is retried faster than once a minute. Pinned in Tasks 5 and 6.

## File structure

| Path | Responsibility |
| --- | --- |
| `services/live/internal/traffic/tiles.go` | Which tiles; fetching one; reducing it to slow roads |
| `services/live/internal/traffic/traffic.go` | The refresh loop, the cap, the idle rule, the file |
| `services/live/internal/server/http.go`, `cmd/live/main.go` | `GET /traffic`, health, env |
| `services/live/testdata/traffic/` | A hand-built tile for tests; the illustrative sample for replay |
| `packages/ui/src/tokens/tokens.json` | The four `traffic-*` colours |
| `apps/web/src/baymap/traffic.ts` | The file's type, parsing, words, heat points |
| `apps/web/src/baymap/trafficLayers.ts` (lazy) | The two layers |
| `apps/web/src/baymap/TrafficRow.tsx` | The switch, note, key and attribution |

---

### Task 1: Two confirmations, before any code

**Files:** none; the result is a comment on the issue and a section in `docs/handoff/traffic.md`.

- [ ] **Step 1: The allowance.** With the owner (who holds the key and the TomTom account), read the account's plan page and record: the number of free **tile** requests a day for the Traffic API's flow tiles (TomTom's public pages have given both 50,000 a day and 2,500 a month), and whether the key is for this API or for the newer Orbis one the documentation now points new integrations at.
  - 14,400 a day or more: go on with the values in Global Constraints.
  - Less: lengthen the interval so a day's tiles fit inside 90% of the allowance. If that makes it longer than **15 minutes**, stop and say so on the issue: traffic that old isn't worth drawing.
  - An Orbis-only key: stop and ask on the issue; the endpoints differ and this plan doesn't cover them.
- [ ] **Step 2: The terms.** Read TomTom's Maps APIs terms (<https://developer.tomtom.com/legal/terms-and-conditions> and the product terms it links) for two things, and quote the clause for each in the handoff:
  - whether traffic may be shown over a map that isn't TomTom's. If not: **the layer doesn't ship.** Close the issue with the clause.
  - whether a server may hold a reduced copy for a few minutes and serve it to riders. If not: **stop.** The fallback (the page loading TomTom's tiles itself with a key locked to the site's domain) is a different, smaller design and needs its own brief from the owner.
- [ ] **Step 3: Record** both answers, the attribution wording the terms require, and the cap you will set, as a comment on the issue. Ask the owner to set the secret: `fly secrets set TOMTOM_API_KEY=… --app caltrip-live`.

---

### Task 2: Tiles: which, fetching, reducing

**Files:**
- Create: `services/live/internal/traffic/tiles.go`, `tiles_test.go`, `services/live/testdata/traffic/tile.pbf` (built by the test helper from a few hand-written lines, not from TomTom)
- Modify: `services/live/go.mod` (`github.com/paulmach/orb`)

**Interfaces:**
- Produces:

```go
package traffic

var BBox = [4]float64{-122.75, 37.0, -121.5, 38.2} // lon, lat: the freeways round the Bay; narrower than the map's box, which is mostly ocean to the west
const Zoom = 10
type Tile struct{ Z, X, Y int }
func Tiles(bbox [4]float64, zoom int) []Tile // row by row, west to east

type Step int // 1 slower, 2 much slower, 3 crawling, 4 closed
func StepOf(level float64, closed bool) (Step, bool) // false: not slow enough to draw

type Fetcher struct { BaseURL string /* default https://api.tomtom.com */; Key string; Client *http.Client }
// Fetch returns one tile's bytes. Any error it returns has no query string in it.
func (f *Fetcher) Fetch(ctx context.Context, t Tile) ([]byte, error)
var ErrRefused = errors.New("tomtom refused the request") // 403 or 429; wraps the status

type Segment struct { Step Step; Line [][2]float64 /* lon, lat */ }
// Reduce decodes one tile and returns its slow roads in WGS84, clipped to the tile's own bounds.
func Reduce(b []byte, t Tile) ([]Segment, error)
```

- The request: `GET {BaseURL}/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf?key=…&roadTypes=[0,1,2]&tags=[road_type,traffic_level,road_closure]&margin=0`, with `Accept-Encoding: gzip`. In the `relative` tiles `traffic_level` is the share of free-flow speed, 0 to 1; `road_closure` is present and true on a closed road. The layer is named `Traffic flow`.

- [ ] **Step 1: Write the failing tests.**

```go
func TestTilesForTheBay(t *testing.T)          // Tiles(BBox, Zoom): 25 tiles, x 162..166, y 394..398
func TestStepOf(t *testing.T)                  // 0.80→(0,false); 0.75→(0,false); 0.74→1; 0.5→1; 0.49→2; 0.25→2; 0.24→3; 0→3; any level with closed→4
func TestRequestShape(t *testing.T)            // path /traffic/map/4/tile/flow/relative/10/163/395.pbf; roadTypes=[0,1,2]; margin=0; key is the Fetcher's
func TestErrorsNeverCarryTheKey(t *testing.T)  // a server that hangs (ctx timeout), one that closes the connection, and a 500: err.Error() contains neither the key nor "key="
func TestRefusalsAreErrRefused(t *testing.T)   // 403 and 429: errors.Is(err, ErrRefused)
func TestReduceKeepsOnlySlowRoads(t *testing.T) // the test tile has 4 lines at 0.9, 0.6, 0.2 and closed: 3 segments, steps 1, 3, 4
func TestReduceProjectsToTheTile(t *testing.T) // a line from the tile's corner to its centre comes out at the tile's NW corner and centre, to 1e-4 degrees
func TestReduceClipsToTheTile(t *testing.T)    // a line running 200 units past the tile's edge ends on the edge
func TestReduceIgnoresOtherLayersAndJunk(t *testing.T) // an unknown layer is skipped; random bytes are an error, not a panic
```

- [ ] **Step 2: Run and see them fail.** `cd services/live && go test ./internal/traffic/`
- [ ] **Step 3: Implement.** Decode with `orb/encoding/mvt` and project with the tile; clip with `orb/clip`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: fetch and reduce TomTom flow tiles`

---

### Task 3: The refresh, the cap, the file

**Files:**
- Create: `services/live/internal/traffic/traffic.go`, `traffic_test.go`, `services/live/testdata/traffic/illustrative.json`

**Interfaces:**
- Consumes: `Tiles`, `Fetcher`, `Reduce` (Task 2).
- Produces:

```go
type Options struct {
    Fetch     func(ctx context.Context, t Tile) ([]byte, error) // nil: traffic is off
    Every     time.Duration // default 3 * time.Minute
    PerDay    int           // default 13000 tiles
    IdleAfter time.Duration // default 15 * time.Minute
    Now       func() time.Time
    Log       *slog.Logger
    Sample    []byte        // replay: served as it is, with source "replay"
}
type Service struct{ /* ... */ }
func New(o Options) *Service
func (s *Service) Run(ctx context.Context)     // ticks every Every; each tick refreshes only if asked for within IdleAfter and the cap allows
func (s *Service) File() (body []byte, etag string, ok bool) // the last complete file, gzip-ready JSON; marks "asked for now" and, after a quiet spell, starts a refresh at once
type Health struct { Enabled bool `json:"enabled"`; AsOf *time.Time `json:"asOf"`; TilesToday int `json:"tilesToday"`; Cap int `json:"cap"`; Capped bool `json:"capped"`; LastError string `json:"lastError,omitempty"` }
func (s *Service) Health() Health
const MaxAge = 15 * time.Minute // File reports !ok once the last complete copy is older than this
```

- The file is GeoJSON with three extra members: `{"type":"FeatureCollection","asOf":"…","source":"tomtom","attribution":"© TomTom","features":[…]}`, one `MultiLineString` feature per step present, `properties: {"step": n}`, coordinates to 5 decimals, each line simplified to 15 m. Budget: **150 KB gzip**; over it, the tolerance doubles until it fits.
- A refresh fetches the tiles four at a time inside a 20 s deadline. **Every tile must succeed** for the file to be replaced. On `ErrRefused` the refresh stops at once and the next one waits 15 minutes.
- The day is UTC. On start the day's spend is taken as `elapsed share of the day × (tiles per refresh × refreshes per day)`, not zero.
- `illustrative.json` is the same shape with `"source":"replay"`, `"attribution":"Illustrative"`: four or five stretches traced along US-101, I-280 and I-880 from OpenStreetMap, steps given by hand, under 20 KB.

- [ ] **Step 1: Write the failing tests** (a fake clock and a fake `Fetch`):

```go
func TestNoKeyMeansOff(t *testing.T)                 // Fetch nil: File() !ok; Health().Enabled false; Run returns without fetching
func TestIdleFetchesNothing(t *testing.T)            // three ticks with no File() call: 0 fetches
func TestAskingStartsARefresh(t *testing.T)          // File() after idle: 25 fetches begin without waiting for the tick
func TestFileAfterARefresh(t *testing.T)             // ok; parses as GeoJSON; features sorted by step; asOf is the refresh time
func TestPartialFailureKeepsTheLastFile(t *testing.T) // tile 17 errors: File() is still the previous body and asOf; Health().LastError set, without a URL
func TestRefusalBacksOff(t *testing.T)               // a 429 on the 3rd tile: the other 22 are not fetched; no fetch for the next 15 min
func TestCapStopsFetching(t *testing.T)              // PerDay 60: two refreshes (50 tiles), then none; Health().Capped true; the next UTC day it fetches again
func TestSpendAssumedOnStart(t *testing.T)           // started at 12:00 UTC: TilesToday == 6000 before any fetch
func TestOldFileIsNotServed(t *testing.T)            // 16 min after the last complete refresh, with refreshes failing: File() !ok
func TestSampleInReplay(t *testing.T)                // Sample set: File() ok with source "replay"; 0 fetches
func TestFileFitsTheBudget(t *testing.T)             // 25 tiles of 400 dense lines each: gzip(body) <= 150<<10
func TestRoadAcrossTwoTilesIsNotDoubled(t *testing.T) // one straight road through two neighbouring tiles: total line length in the file within 1% of the road's length
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `go test ./internal/traffic/`. Expected: PASS.
- [ ] **Step 5: Commit** `live: traffic refresh with a daily cap`

---

### Task 4: Serve it

**Files:**
- Modify: `services/live/internal/server/http.go`, `poller.go` (`Health` gains `Traffic *traffic.Health`), `server_test.go`, `services/live/cmd/live/main.go`, `main_test.go`, `services/live/fly.toml`, `services/live/Dockerfile` (copy the sample), `services/live/README.md`

**Interfaces:**
- Produces: `GET /traffic`: 200 with the file (`Content-Type: application/geo+json`, `Cache-Control: public, max-age=60`, `ETag`; 304 on a matching `If-None-Match`; gzip when accepted), or 503 `{"error":"traffic unavailable"}` when off, capped, or older than `MaxAge`. Same CORS as the other routes. `Handler` takes the service as a new last argument, `nil` allowed.
- Env: `TOMTOM_API_KEY` (absent: off), `TRAFFIC_EVERY` (default `3m`), `TRAFFIC_TILES_PER_DAY` (default `13000`), `TRAFFIC_BASE_URL` (tests). In replay mode with no key the sample is served. `fly.toml` documents the secret in its header comment, as it does the 511 keys.

- [ ] **Step 1: Write the failing tests**: `/traffic` is 503 with no service and with one that has no file; 200 with the right headers and body once it has one; 304 on a matching ETag; an origin outside `ALLOWED_ORIGINS` gets no CORS header; `/healthz` carries `traffic` with no key in it; `main` with `TOMTOM_API_KEY` unset logs "traffic off: no key" once and starts.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm live:test`, then `pnpm live:dev` and `curl -si localhost:8787/traffic | head -12`. Expected: PASS; 200 with `"source":"replay"`.
- [ ] **Step 5: Commit** `live: GET /traffic`

---

### Task 5: Colours, and the file on the page

**Files:**
- Modify: `packages/ui/src/tokens/tokens.json`, `packages/ui/test/tokens.test.ts`, `packages/ui/README.md`
- Create: `apps/web/src/baymap/traffic.ts`
- Test: `apps/web/src/baymap/traffic.test.ts`

**Interfaces:**
- Produces, in the kit, four colour tokens (start values; `usage` says which step):

| name | light | dark |
| --- | --- | --- |
| `traffic-1` | `#d99a1c` | `#f0b840` |
| `traffic-2` | `#c9641a` | `#e88a3a` |
| `traffic-3` | `#a04a1e` | `#cf6a3c` |
| `traffic-4` | `#5e1524` | `#b0425a` |

- Produces, in the app:

```ts
export const TRAFFIC_KEY = "caltrip.mapTraffic";
export const TRAFFIC_POLL_MS = 60_000;
export type TrafficStep = 1 | 2 | 3 | 4;
export const STEP_WORDS: Record<TrafficStep, string>; // "Slower than usual", "Much slower", "Crawling", "Closed"
export interface TrafficFile { asOf: string; source: "tomtom" | "replay"; attribution: string; features: GeoJSON.Feature<GeoJSON.MultiLineString, { step: TrafficStep }>[] }
export type TrafficState = { kind: "off" } | { kind: "loading" } | { kind: "on"; file: TrafficFile } | { kind: "unavailable" };
/** The file, or null for anything that isn't one (a 503 body, HTML, a step outside 1 to 4, coordinates that aren't numbers). */
export function parseTraffic(json: unknown): TrafficFile | null;
/** "Traffic from TomTom, 2 min ago" | "Traffic from TomTom, just now" | "Illustrative traffic, from a recording" | "Loading traffic" | "Traffic isn't available right now" */
export function trafficNote(s: TrafficState, now: number): string;
/** A point every `everyM` metres along each line, weighted 0.25, 0.5, 0.75, 1 by step: what the far-zoom glow is drawn from. */
export function heatPoints(file: TrafficFile, everyM?: number /* 300 */): GeoJSON.FeatureCollection<GeoJSON.Point, { weight: number }>;
export function loadOn(storage: Pick<Storage, "getItem"> | undefined): boolean;   // false on any failure: off at first
export function saveOn(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, on: boolean): void; // never throws
```

- [ ] **Step 1: Write the failing tests.** Kit: each `traffic-*` is 3:1 against `canvas` and against `map-road` in its theme; the four differ from each other in lightness by at least 8 points in order (so the ramp reads without hue); none is within CIE76 ΔE 20 of `signal` in either theme. App: `parseTraffic` on a good file, on `{"error":"traffic unavailable"}`, on a string, on a feature with `step: 7`; each `trafficNote` wording, with ages of 20 s ("just now"), 2 min and 14 min; `heatPoints` on a 900 m line gives 4 points with the step's weight; `loadOn` with blocked storage is `false`.
- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/ui test -- tokens && pnpm --filter @caltrip/web test -- traffic`
- [ ] **Step 3: Implement**; run `pnpm tokens`. If a start value fails a test, move it along the amber-to-oxblood line (darker and browner, never redder) until it passes, and write the final values in the kit README.
- [ ] **Step 4: Run** `pnpm --filter @caltrip/ui check && pnpm --filter @caltrip/web test`. Expected: PASS.
- [ ] **Step 5: Commit** `kit: the traffic ramp` and, separately, `map: the traffic file on the page`

---

### Task 6: The layers and the switch

**Files:**
- Create: `apps/web/src/baymap/trafficLayers.ts`, `apps/web/src/baymap/TrafficRow.tsx`
- Modify: `apps/web/src/baymap/style.ts` (`trafficPaint(theme)`), `apps/web/src/baymap/sheets.tsx` (one row in the Bay sheet, after Systems), `apps/web/src/islands/BayMap.tsx` (mount, attribution), `apps/web/src/baymap/BayMap.module.css`
- Test: `apps/web/src/baymap/traffic-row.test.tsx`, `style.test.ts`

**Interfaces:**
- Consumes: `LAYER.trafficSlot` and the controller's `map` (M3); `MarkKey`, `Toggle` (kit); `LIVE_URL` from `../lib/mode`.
- Produces:

```ts
// trafficLayers.ts (lazy)
export const TRAFFIC_LAYERS = ["traffic-heat", "traffic-lines"] as const; // both added before LAYER.trafficSlot
export function addTraffic(map: import("maplibre-gl").Map, theme: Theme): { set(file: TrafficFile | null): void; setTheme(t: Theme): void; remove(): void };
// TrafficRow.tsx
export function TrafficRow(p: { state: TrafficState; on: boolean; onChange(on: boolean): void; now: number }): JSX.Element;
```

- Paint: `traffic-heat` is a heatmap from `heatPoints`, shown in the far band and fading out between zoom 10.6 and 11.5; `traffic-lines` fades in over the same range, coloured by step from the four tokens, widths 2, 3, 4.5 and 4.5 px, step 4 dashed.
- The row is a `Toggle` labelled "Traffic" with the description "Slow roads, cars only", `trafficNote` under it, and, while on, a `MarkKey` titled "Traffic" with the four steps (a short line in the step's colour and width, and its words).
- While on, the island fetches `${LIVE_URL}/traffic` at once and every `TRAFFIC_POLL_MS` (never faster, whatever the answer), stops when switched off or the page is hidden, and adds the file's `attribution` beside OpenStreetMap's. With no `LIVE_URL` (fixture mode) the row is disabled: "Traffic needs the live service". A file whose `source` is `replay` is drawn only by the dev server (`ACCEPT_REPLAY`), with the illustrative note; a built site treats it as unavailable, as it does replayed trains.

- [ ] **Step 1: Write the failing tests**: the row off shows no key and no note beyond the description; on with a file shows the note and four key rows in words; `unavailable` shows "Traffic isn't available right now" and the switch is still enabled; in `style.test.ts`, with the traffic layers added the style validates and both sit after `roads` and before every transit layer.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/web test && pnpm build && pnpm check`. Expected: PASS; script size within 70 KB.
- [ ] **Step 5: Commit** `map: the traffic layer and its switch`

---

### Task 7: Browser tests, docs, verify

**Files:**
- Create: `apps/web/e2e/map-traffic.spec.ts`, `apps/web/e2e/fixtures/traffic.json` (a copy of `illustrative.json`), `docs/handoff/traffic.md`
- Modify: `docs/map.md` › Traffic, `services/live/README.md`, `docs/facts.md` (the source line for traffic)

- [ ] **Step 1: Write the browser tests.** The `e2e` build's live service is `http://live.test` (M3 Task 12); route `http://live.test/traffic` to the fixture with its `source` set to `tomtom` (a built site treats a `replay` file as unavailable, which one test checks on its own):

```ts
test("traffic is off at first and nothing is fetched", …);                 // no request to /traffic before the switch
test("switching it on draws it under every transit line", …);              // both layers exist; their index in map.getStyle().layers is below system-casing and caltrain
test("the note says where it is from and how old; TomTom is credited", …);
test("zoomed out it is a glow, zoomed in it is lines", …);                 // layer opacity at zoom 9.5 and 12
test("a 503 says traffic isn't available and the map is otherwise unchanged", …);
test("the page never talks to TomTom", …);                                 // no request whose host ends in tomtom.com during the whole test
test("the choice survives a reload", …);
test("no control is covered with the layer on", …);                        // the map-chrome overlap helper, both sizes
```

- [ ] **Step 2: Run** `pnpm --filter @caltrip/web e2e`. Expected: PASS.
- [ ] **Step 3: Accessibility and screenshots** on `/map/` with the layer on, at 390×844 and 1440×900, light and dark; check by eye that every transit line still reads over the worst congestion (the test for 3:1 covers the tokens; this covers the picture).
- [ ] **Step 4: After the owner merges and sets the secret**, check on production: `curl -s https://caltrip-live.fly.dev/healthz` shows `traffic.enabled` true and `tilesToday` rising by 25 a refresh only while someone has the layer on; the layer on `/map/` matches a traffic map of the Bay at the same minute. Say in the PR that this check waits for the merge and the secret.
- [ ] **Step 5: Docs and handoff** (the two confirmations with their clauses, the cap set, the final colours), then `pnpm build && pnpm check && pnpm live:test`. Expected: PASS.
- [ ] **Step 6: Commit** `map: browser tests, docs and handoff for traffic`

## Self-check before the PR

- `git grep -n "tomtom" apps/web/src` shows no URL: the page knows TomTom only as a word in the note.
- `git grep -n "TOMTOM_API_KEY"` shows only the name, in `main.go`, `fly.toml` comments and docs.
- Nothing under `services/live/testdata/traffic/` came from TomTom.
