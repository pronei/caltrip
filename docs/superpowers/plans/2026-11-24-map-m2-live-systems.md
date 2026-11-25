# Map M2: Live for Every System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The live service places every drawn system's trains on their lines and lists the next departures of each system a Caltrain station connects to, and says where each figure came from.

**Architecture:** The poller gains three feeds beside Caltrain's three: 511's regional trip updates and vehicle positions (one request each for every agency) and BART's own keyless stop-time feed. A new `netview` package turns them, the network file from M1 and Caltrain's existing merged state into two new views, `network` (every train: which line, how far along, how fresh, next stop) and `connections/<station>`. Caltrain's views, topics and merge are untouched except for the four placing and budget fixes named below.

**Tech Stack:** Go 1.25 (`services/live`), the GTFS-realtime bindings already vendored, TypeScript and Vitest (`@caltrip/data` live client), GitHub Actions for the one recording.

**Spec:** [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../specs/2026-11-24-map-rework-design.md) › Systems, Trains, Area, Data: live, Open checks. Read it first. M1's plan (`2026-11-24-map-m1-network-data.md`, Task 1) defines the network file this reads.

## Global Constraints

- Exactly one instance runs in production. 511 allows 60 requests an hour per key; keys are used in plain round-robin, each inside its own limit. Nothing here varies a request per key, staggers keys to hide them, or works round a refusal. If the budget below doesn't fit, poll more slowly.
- **511 budget: at most 240 requests an hour** with all five keys, and never more than 0.9 of (usable keys × 60).
- Keys come from `TRANSIT_511_API_KEYS` (Fly secret) and, for the one recording, the Actions secret `TRANSIT_511_API_KEY`. Never print, log or commit a value. BART's feed needs no key.
- Every vehicle and every departure says where it came from: `reported` (the operator's position), `estimated` (placed from the operator's expected stop times) or `timetable`. Replayed data is `illustrative`, as now.
- BART, VTA and Muni have no timetable here: when their feed is silent their trains and times are absent, never guessed.
- The `vehicles`, `station`, `trip` and `alerts` topics keep their wire format: the deployed site reads them.
- `pnpm live:test` and `pnpm --filter @caltrip/data check` green; `pnpm build && pnpm check` green at the end.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **A regional response that is huge, truncated or not protobuf.** It is rejected like a bad Caltrain feed, the last good copy keeps serving until stale, memory stays inside the machine, and Caltrain's views are unaffected. Pinned in Tasks 3 and 7.
2. **A trip first seen mid-run** (after a restart). It is placed approaching its next stop with no previous stop, so no tail is drawn, and never shown at a stop it has not reached. Pinned in Tasks 4 and 5.
3. **An id the network file doesn't know** (a new route, a renumbered platform, a bus). The vehicle is left out and counted, not drawn on the wrong line. Pinned in Tasks 2 and 5.
4. **Keys retire or are refused while running.** Caltrain's feeds keep their pace as long as they fit; the regional feeds slow, then switch off, and their systems say so. Pinned in Task 7.
5. **BART's feed is down while 511's is up** (and the reverse). Each system goes stale on its own row; the others stay live. Pinned in Task 5.

## File structure

| Path | Responsibility |
| --- | --- |
| `.github/workflows/record-feeds.yml`, `services/live/scripts/record.sh` | One recording of every feed at the same instants |
| `services/live/cmd/feedstat/` (new) | Measures a recording; trims regional frames to the systems drawn |
| `services/live/internal/feed/` | New kinds, a keyless source, a source that routes by kind, replay of the new files |
| `services/live/internal/netdata/` (new) | Loads `network.json` and `network-timetables.json`; lookups by feed id |
| `services/live/internal/place/` (new) | Pure placing: along a line, between two stops, the per-trip memory |
| `services/live/internal/netview/` (new) | The two views and their diffs |
| `services/live/internal/server/` | Poll, publish and serve them; the budget rule |
| `services/live/internal/merge/merge.go`, `internal/feed/keypool.go` | #155, #156, #154, #159 |
| `packages/data/src/live/` | Types, topics and normalisers for the two views |
| `apps/web/src/lib/positions.ts` | #161 |

---

### Task 1: Record and measure

**Files:**
- Create: `.github/workflows/record-feeds.yml`, `services/live/cmd/feedstat/main.go`, `services/live/cmd/feedstat/main_test.go`
- Modify: `services/live/scripts/record.sh`
- Create (from the run): `services/live/testdata/bay/<stamp>/*.pb`, `docs/handoff/live-systems-measurement.md`

**Interfaces:**
- Produces: `scripts/record.sh` with `FEEDS=all` writes, per poll, `tripupdates.pb`, `vehiclepositions.pb` (agency CT), `regional-tripupdates.pb`, `regional-vehiclepositions.pb` (agency RG), `bart-tripupdates.pb` (`https://api.bart.gov/gtfsrt/tripupdate.aspx`), and `servicealerts.pb` in the first poll only, copied into the rest. Default without `FEEDS` is unchanged.
- Produces: `go run ./cmd/feedstat measure <dir> --network <network.json>` prints the table below as Markdown; `go run ./cmd/feedstat trim <dir> --network <network.json>` rewrites each `regional-*.pb` keeping only entities whose route is in the network file.
- The run: **8 polls, 75 s apart: 33 requests on one key in ten minutes.** Before running it, ask on the issue whether the `TRANSIT_511_API_KEY` Actions secret is also one of the service's keys; if it is, run after 22:00 Pacific. Run it during service hours otherwise (weekday, 07:00 to 19:00 Pacific), so every system has trains out.

`measure` reports, and the handoff records:

| Measurement | Decides |
| --- | --- |
| Size of each regional response (bytes; entity count) | Whether the memory guard in Task 3 holds |
| Per operator in the network file: trips with positions, trips with predictions | `Positions` per system in Task 5 (`reported`, `estimated` or `none`) |
| Caltrain: for each train in both, the regional entity's timestamp minus the CT feed's | Recorded only. Caltrain's own calls stay in this package; a later change may drop them if the median is under 5 s |
| Share of regional entities' `route_id` and `stop_id` found in the network file, per system | Under 95% for a system is a bug in M1's ids to raise on its issue |
| Share of BART feed `stop_id`s found as `"BA:" + id` | Under 95%: Task 2's `netdata` also matches BART by the id up to its first `-` or `_`; still under: stop and ask on the issue |

- [ ] **Step 1: Write the failing test** for `feedstat`: build two small feed messages in the test (one RG trip update on `SC:Blue`, one on a bus route `SC:22`; one position each), write them as a frame, and assert `trim` leaves only the `SC:Blue` entities and `measure`'s output has a row `| vta | 1 | 1 |`.
- [ ] **Step 2: Run it and see it fail.** `cd services/live && go test ./cmd/feedstat/`
- [ ] **Step 3: Write `feedstat` and extend `record.sh`.**
- [ ] **Step 4: Write `record-feeds.yml`** (`workflow_dispatch`; steps: record with `FEEDS=all OUT=testdata/bay`, `feedstat measure` into the job summary, `feedstat trim`, upload `testdata/bay` and the summary as an artifact). To run it from your branch, add a temporary `push:` trigger for the branch; remove it once you have the artifact.
- [ ] **Step 5: Run it, commit the trimmed frames** under `services/live/testdata/bay/` (at most **1.5 MB** in all; drop polls from the end if over) and the measurement into `docs/handoff/live-systems-measurement.md`. Read BART's developer licence (`https://www.bart.gov/schedules/developers/developer-license-agreement`) and record in the same file whether it allows showing estimated positions and times with attribution. If it does not, Tasks 5 and 6 leave BART's `Positions` as `none` with the note "BART's licence doesn't allow this".
- [ ] **Step 6: Commit** `live: one recording of every feed, measured and trimmed`

---

### Task 2: The network file in Go

**Files:**
- Create: `services/live/internal/netdata/netdata.go`, `netdata_test.go`, `services/live/internal/netdata/testdata/network.json` (a 3-line, 9-station network written for the tests)
- Modify: `services/live/Dockerfile` (copy `packages/data/generated/network.json` and `network-timetables.json` to `/data/`), `services/live/cmd/live/main.go` (`NETWORK_PATH`, default beside `SCHEDULE_PATH`)

**Interfaces:**
- Produces:

```go
package netdata

type Stop struct { Station string; AlongM float64 }
type Line struct { ID, System, Name, Color string; RouteIDs []string; Shape [][2]float64 /* lon, lat */; LengthM float64; Stops []Stop }
type Station struct { ID, System, Name string; Lon, Lat float64; StopIDs []string }
type Network struct { /* unexported indexes */ }

func Load(path string) (*Network, error)                 // a missing file is an error; main.go logs it and runs without the two new views
func (n *Network) Systems() []string                     // in the file's order
func (n *Network) Lines(system string) []*Line
func (n *Network) LineByRoute(routeID string) (*Line, bool)
func (n *Network) StationByStop(stopID string) (*Station, bool) // exact id, then "BA:"+id for BART's own feed
func (n *Network) StopOn(l *Line, station string) (Stop, int, bool) // the stop and its index in l.Stops
func (n *Network) Interchanges(caltrainStation string) []string     // systems, in the file's order
func (n *Network) Near(caltrainStation, system string) (*Station, bool) // that system's nearest station to it
func (l *Line) At(alongM float64) (lon, lat float64)      // clamped to the line

type Timetables struct{ /* trips by system and station */ }
func LoadTimetables(path string) (*Timetables, error)     // a missing file is not an error: an empty set
func (t *Timetables) Next(system, station string, after time.Time, n int) []Departure
type Departure struct { Line, Destination string; At time.Time }
```

- [ ] **Step 1: Write the failing tests**: `LineByRoute("BA:Red-S")` finds `bart:red`; `StationByStop("MLBR")` and `StationByStop("BA:MLBR-1")` both find `bart:mlbr`; `StationByStop("SF:99999")` is not found; `At(-5)` and `At(LengthM+5)` return the line's ends; `At` halfway along a two-point line returns its midpoint to 1e-6; `Interchanges("millbrae")` is `["bart"]`; `Timetables.Next` returns trips in time order, on the right day type, and handles a time past 24:00.
- [ ] **Step 2: Run and see them fail.** `go test ./internal/netdata/`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: read the network file`

---

### Task 3: The three new feeds

**Files:**
- Modify: `services/live/internal/feed/feed.go`, `replay.go`, `validate.go`, `feed_test.go`
- Create: `services/live/internal/feed/open.go`, `mux.go`

**Interfaces:**
- Produces:

```go
const (
    RegionalTripUpdates      Kind = "regional-tripupdates"
    RegionalVehiclePositions Kind = "regional-vehiclepositions"
    BARTTripUpdates          Kind = "bart-tripupdates"
)
var NetworkKinds = []Kind{RegionalTripUpdates, RegionalVehiclePositions, BARTTripUpdates} // Kinds stays Caltrain's three
func (k Kind) Costs511() bool // false only for BARTTripUpdates

// Open fetches a keyless feed.
type Open struct { URL string; Client *http.Client }
func (o *Open) Fetch(ctx context.Context, _ Kind) ([]byte, error)

// Mux sends each kind to its source; a kind with none returns ErrNoSource.
type Mux map[Kind]Source
func (m Mux) Fetch(ctx context.Context, k Kind) ([]byte, error)
var ErrNoSource = errors.New("no source for this feed")

const MaxBody = 24 << 20 // a response larger than this is refused unread
// Keep drops every entity whose route isn't wanted, in place, and reports how many it kept and dropped.
func Keep(m *gtfs.FeedMessage, wanted func(routeID string) bool) (kept, dropped int)
```

- `HTTP.Fetch` maps the regional kinds to the same two 511 paths with `agency=RG`; nothing else about the request changes.
- `Replay` serves `<kind>.pb` for the new kinds from frames that have them and `ErrNoSource` from frames that don't, so `testdata/evening` still replays.
- `Validate` for the new kinds: no known-trips check; the header timestamp and plausibility checks as now, with positions plausible inside lon −123.1…−121.2, lat 36.9…38.3.

- [ ] **Step 1: Write the failing tests.**

```go
func TestHTTPRegionalAsksForRG(t *testing.T)      // the request path is /transit/vehiclepositions and agency=RG; api_key is the pool's next key
func TestOpenNeedsNoKey(t *testing.T)             // no api_key parameter is sent
func TestBodyOverLimitIsRefused(t *testing.T)     // a server streaming MaxBody+1 bytes: error, and at most MaxBody+1 bytes read
func TestTruncatedProtobufIsAnError(t *testing.T) // Decode(b[:len(b)/2]) fails; the caller's last good copy is untouched
func TestKeepDropsOtherRoutes(t *testing.T)       // 3 entities, 1 wanted: kept 1, dropped 2, len(m.Entity) == 1
func TestReplayWithoutNewFiles(t *testing.T)      // testdata/evening: Fetch(RegionalTripUpdates) is ErrNoSource, Fetch(TripUpdates) still works
func TestReplayBay(t *testing.T)                  // testdata/bay: all six kinds decode
```

- [ ] **Step 2: Run and see them fail.** `go test ./internal/feed/`
- [ ] **Step 3: Implement.** Read bodies through `io.LimitReader(body, MaxBody+1)`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: regional and BART feeds`

---

### Task 4: Placing

**Files:**
- Create: `services/live/internal/place/place.go`, `memory.go`, `place_test.go`

**Interfaces:**
- Consumes: `netdata.Line` (Task 2).
- Produces:

```go
package place

const ApproachSpeed = 11.0 // m/s, start value: used only for a trip seen at its last stop with nothing to pace it by

// Along is how far along l the point (lon, lat) is, and how far off the line it lies.
// hint is the train's last known alongM, or -1: where a shape passes the same street twice the pass nearer hint wins.
func Along(l *netdata.Line, lon, lat, hint float64) (alongM, offM float64)

// Between places a train with no reported position at now: the share of the time from prevAt to nextAt gone,
// of the way from prevM to nextM. Clamped: never before prevM, never past nextM.
func Between(prevM float64, prevAt time.Time, nextM float64, nextAt, now time.Time) float64

// Approach places a trip whose previous stop time is unknown: back from nextM by the time left at pace
// (seconds per metre), no further back than limitM. pace <= 0 means ApproachSpeed.
func Approach(nextM float64, nextAt, now time.Time, pace, limitM float64) float64

type StopTime struct { Station string; At time.Time }
// Memory remembers each trip's last expected time at each stop, until told to forget.
type Memory struct{ /* ... */ }
func NewMemory() *Memory
// Observe records a trip's current list of expected stop times and returns the stop that has just dropped
// off the front of it (the stop the train has left) with its last expected time; ok is false until one has.
func (m *Memory) Observe(trip string, upcoming []StopTime) (left StopTime, ok bool)
func (m *Memory) Forget(seenBefore time.Time) // drops trips not observed since
```

- [ ] **Step 1: Write the failing tests** (a straight 10 km test line with stops at 0, 4,000 and 10,000 m; a hairpin line that goes out 1 km and back):

```go
func TestAlongOnTheLine(t *testing.T)        // a point 3,000 m along and 40 m to one side: alongM within 5 of 3000, offM within 2 of 40
func TestAlongHairpinUsesHint(t *testing.T)  // the same point with hint 200 gives ~300; with hint 1,800 gives ~1,700
func TestBetween(t *testing.T)               // 4,000 → 10,000 over 6 min: at +3 min 7,000; before prevAt 4,000; after nextAt 10,000
func TestBetweenNextAtBeforePrevAt(t *testing.T) // times out of order (a feed correction): returns nextM, never NaN
func TestApproachPacedByTheNextSegment(t *testing.T) // 60 s left at 0.05 s/m: 1,200 m short of nextM; with limitM nearer, limitM
func TestApproachDefaultPace(t *testing.T)   // pace 0, 100 s left: 1,100 m short
func TestMemoryFirstSeenHasNoPrevious(t *testing.T) // first Observe: ok false
func TestMemoryStopDropsOff(t *testing.T)    // [A 12:00, B 12:04] then [B 12:05]: left == {A, 12:00}, ok
func TestMemoryKeepsLastExpectedTime(t *testing.T) // [A 12:00,B] then [A 12:01,B] then [B]: left.At == 12:01
func TestMemoryForget(t *testing.T)
```

- [ ] **Step 2: Run and see them fail.** `go test ./internal/place/`
- [ ] **Step 3: Implement.** `Along` walks the shape's segments; with a hint it prefers the candidate within 150 m of the best that is nearest the hint.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: place a train along its line`

---

### Task 5: The network view

**Files:**
- Create: `services/live/internal/netview/types.go`, `network.go`, `diff.go`, `network_test.go`

**Interfaces:**
- Consumes: `netdata` (Task 2), `feed.Keep` (Task 3), `place` (Task 4), `merge.State`, `merge.Feed`, `merge.Header`, `merge.Event`, `merge.Changes`.
- Produces (the JSON names are the contract M3 and M4 build on):

```go
type StopAt struct {
    Station string    `json:"station"`
    AlongM  float64   `json:"alongM"`
    At      time.Time `json:"at"` // when the train left it (prev) or is expected at it (next)
}
type Vehicle struct {
    ID          string     `json:"id"`     // Caltrain: the train number; others "<system>:<trip id>"
    System      string     `json:"system"`
    Line        string     `json:"line"`
    AlongM      float64    `json:"alongM"`
    Reverse     bool       `json:"reverse,omitempty"` // travelling toward the line's start
    AsOf        time.Time  `json:"asOf"`              // when AlongM was true
    Source      string     `json:"source"`            // reported | estimated | timetable
    Standing    string     `json:"standing,omitempty"` // the station it is stopped at
    Prev        *StopAt    `json:"prev,omitempty"`    // absent for a trip that has not yet been seen to pass a stop
    Next        *StopAt    `json:"next,omitempty"`
    Label       string     `json:"label,omitempty"`   // Caltrain: "Express 522"; others the feed's headsign, where it gives one
    Destination string     `json:"destination,omitempty"`
    Provenance  merge.Provenance `json:"provenance"`  // live | schedule | illustrative
}
type SystemStatus struct {
    System    string     `json:"system"`
    Feed      string     `json:"feed"`      // "511" | "bart" | "replay"
    Positions string     `json:"positions"` // reported | estimated | none
    AsOf      *time.Time `json:"asOf"`
    Stale     bool       `json:"stale"`
    Vehicles  int        `json:"vehicles"`
    Unplaced  int        `json:"unplaced,omitempty"` // entities left out: unknown route or stop, or more than OffLineMax from their line
    Note      string     `json:"note,omitempty"`
}
type NetworkView struct {
    merge.Header                      // follows the regional positions feed
    EverySeconds float64        `json:"everySeconds"` // how often positions are fetched now
    Systems      []SystemStatus `json:"systems"`      // every system in the file, in its order
    Vehicles     []Vehicle      `json:"vehicles"`     // sorted by ID
}
const OffLineMax = 400.0 // metres

type Input struct {
    Now      time.Time
    Replay   bool
    Caltrain *merge.State // nil before the first Caltrain merge
    RegionalTrips, RegionalVehicles, BARTTrips *merge.Feed // nil until a good copy arrives
    Every    time.Duration // the regional positions interval
    Positions map[string]string // per system, from Task 1's measurement: reported | estimated | none
    Notes    map[string]string
}
type Builder struct{ /* network, timetables, memory */ }
func NewBuilder(n *netdata.Network, tt *netdata.Timetables) *Builder
func (b *Builder) Network(in Input) *NetworkView
func DiffNetwork(old, new *NetworkView) (merge.Event, bool)
```

Rules the tests pin:
- **Caltrain** comes from `in.Caltrain.Positions` and `Trips`: `AlongM` is the line's `alongM` at `Between[0]` plus `Fraction` of the way to `Between[1]`; `Source` is `reported`, or `estimated` when `Estimated` is set, or `timetable` when `Provenance` is `schedule`; `Next` is the trip view's first upcoming stop with its expected (else scheduled) time; `Prev` is the stop before it with its departure time; `Label` is the service and number.
- **A system with `Positions: "reported"`**: one vehicle per regional position whose route is on a line; `AlongM` from `place.Along` with the last `AlongM` for that id as the hint; left out and counted in `Unplaced` when `offM > OffLineMax`. `Next` from the regional trip update with the same trip id, where there is one.
- **A system with `Positions: "estimated"`** (BART always): one vehicle per trip update with an upcoming stop. With a previous stop from the builder's `place.Memory`: `place.Between`. Without: `place.Approach`, paced by the trip's following segment where the feed lists a stop after the next, limited to the stop before the next on the line, and `Prev` absent.
- `Reverse` is true when the trip's next stop lies before its previous stop (or, with no previous, before its later stops) on the line.
- `Standing` is set when a position's `current_status` is `STOPPED_AT`, or when an estimate lies before the next stop's time by no more than its dwell and at that stop; a standing vehicle's `AlongM` is the stop's.
- A system is `Stale` when its feed is (`merge.Feed.Stale`). A stale system keeps its row and has no vehicles.
- With `in.Replay`, every `Feed` is `"replay"` and every `Provenance` `illustrative`.

- [ ] **Step 1: Write the failing tests** against `netdata/testdata/network.json` and hand-built feed messages:

```go
func TestCaltrainFromMergedState(t *testing.T)     // Between [millbrae, burlingame], Fraction .5: AlongM is the mean of their alongM; Source reported; Label "Local 150"
func TestCaltrainEstimatedAndTimetable(t *testing.T)
func TestReportedPositionOnItsLine(t *testing.T)   // route SC:Blue, a point 30 m off the line: placed; Next from its trip update
func TestPositionFarFromItsLineIsLeftOut(t *testing.T) // 900 m off: not in Vehicles, Unplaced 1
func TestUnknownRouteIsLeftOut(t *testing.T)       // route SC:22 (a bus): not in Vehicles, not counted in Unplaced
func TestUnknownStopIsLeftOut(t *testing.T)        // a BART trip whose next stop_id is not in the file: Unplaced 1
func TestBARTFirstSeenApproachesWithNoPrev(t *testing.T) // one Network() call: Prev nil, AlongM before Next.AlongM, never at or past it
func TestBARTAfterPassingAStop(t *testing.T)       // two calls, the first stop dropped: Prev set, AlongM == place.Between(...)
func TestReverseDirection(t *testing.T)
func TestBARTDownOthersUp(t *testing.T)            // BARTTrips nil: bart Stale, Vehicles 0; vta's vehicles still there
func TestRegionalDownBARTUp(t *testing.T)
func TestSystemWithNoPositions(t *testing.T)       // Positions "none": row with Note, no vehicles
func TestReplayIsIllustrative(t *testing.T)
func TestDiffNetwork(t *testing.T)                 // one vehicle moved: one upsert; one gone: one remove; nothing changed: no event
func TestBayRecording(t *testing.T)                // testdata/bay, every frame: no panic, every vehicle's AlongM within [0, LengthM] of a real line, at least one bart and one vta vehicle
```

- [ ] **Step 2: Run and see them fail.** `go test ./internal/netview/`
- [ ] **Step 3: Implement.** Call `feed.Keep` on each regional message before anything else touches it. `DiffNetwork` uses the same keyed diff as `merge.DiffVehicles`, keyed by `ID`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: the network view`

---

### Task 6: The connections view

**Files:**
- Create: `services/live/internal/netview/connections.go`, `connections_test.go`

**Interfaces:**
- Produces:

```go
type ConnectionDeparture struct {
    Line        string    `json:"line"`
    LineName    string    `json:"lineName"`
    Color       string    `json:"color"`
    Destination string    `json:"destination,omitempty"`
    At          time.Time `json:"at"`
    Source      string    `json:"source"` // live | estimated | timetable
}
type ConnectionSystem struct {
    System     string                `json:"system"`
    Station    string                `json:"station"`     // that system's station here
    Name       string                `json:"name"`        // its name ("Millbrae")
    Feed       string                `json:"feed"`
    Stale      bool                  `json:"stale"`
    AsOf       *time.Time            `json:"asOf"`
    Departures []ConnectionDeparture `json:"departures"`  // the next 4, soonest first
    Note       string                `json:"note,omitempty"`
}
type ConnectionsView struct {
    merge.Header
    Station string             `json:"station"`
    Systems []ConnectionSystem `json:"systems"` // one per connecting system, in the file's order; [] for a station with none
}
func (b *Builder) Connections(in Input) map[string]*ConnectionsView // one per Caltrain station in the schedule
func DiffConnections(old, new *ConnectionsView) (merge.Event, bool)
```

Rules: a departure is a trip update's expected departure (else arrival) at any of the connecting station's `stopIds`, in the future, `Source: "live"` for 511's, `"estimated"` for BART's own feed. For `ferry` and `rail`, trips the feed doesn't mention come from `Timetables.Next` with `Source: "timetable"`. For `bart`, `vta` and `muni` a silent feed gives `Stale: true`, no departures, `Note: "No live times right now"`.

- [ ] **Step 1: Write the failing tests.**

```go
func TestNextFourSoonestFirst(t *testing.T)
func TestPastDeparturesAreDropped(t *testing.T)
func TestAnyPlatformOfTheStationCounts(t *testing.T)   // updates at BA:MLBR-1 and BA:MLBR-2 both appear under bart at millbrae
func TestFerryFallsBackToItsTimetable(t *testing.T)    // no trip updates for SB: rows with Source "timetable"
func TestBARTSilentHasNoRows(t *testing.T)             // Stale, Note "No live times right now", len(Departures) == 0
func TestStationWithNoConnections(t *testing.T)        // palo-alto in the test network: Systems is [], not nil (JSON `[]`)
func TestDiffConnections(t *testing.T)
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `live: next departures of each connecting system`

---

### Task 7: Poll, publish, serve, and the budget

**Files:**
- Modify: `services/live/internal/server/poller.go`, `intervals.go`, `http.go`, `intervals_test.go`, `server_test.go`, `services/live/cmd/live/main.go`, `main_test.go`, `services/live/internal/feed/keypool.go`, `keypool_test.go`, `services/live/fly.toml`, `services/live/Dockerfile`

**Interfaces:**
- Consumes: `netview.Builder`, `feed.Mux`, `feed.Open`, `feed.NetworkKinds`.
- Produces:
  - Topics `network` and `connections/<station>`; routes `GET /sse/network`, `/now/network`, `/sse/connections/{station}`, `/now/connections/{station}` (unknown station: 404 as `station` does). With no network file, the four routes answer 404 "network data not loaded".
  - `server.Options` gains `Network *netview.Builder`, `Positions map[string]string`, `Notes map[string]string`.
  - `DefaultIntervals()` adds `RegionalVehiclePositions: 60 s`, `RegionalTripUpdates: 150 s`, `BARTTripUpdates: 30 s`. **Cost: 80 + 60 + 12 + 60 + 24 = 236 requests an hour to 511.** `RequestsPerHour` counts only kinds with `Costs511()`.
  - `func (iv Intervals) FitQuota(quota int) (Intervals, bool)` now fits in this order: (1) if everything fits, nothing changes; (2) Caltrain's three keep their pace and the two regional feeds are stretched by one factor to fit what is left; (3) if that would put either regional feed past **10 minutes**, both are switched off (interval 0); (4) if Caltrain's three alone don't fit, they are stretched by one factor, as today.
  - `func Quota(usableKeys, perKey int) int` returns `floor(0.9 × usableKeys × perKey)` (#153). `QUOTA_PER_HOUR`, when set, still wins.
  - `func (p *Poller) Refit(quota int)`: re-fits the intervals while running; `main.go` calls it from `KeyPool.OnRetire` and when a rested key returns (#154).
  - `KeyPool.Report(key, 429)` rests that key for **10 minutes** and doesn't count toward retirement; 401 and 403 count as now. `func (p *KeyPool) Usable() int`.
  - `/healthz`: status `"down"` and HTTP 503 when no key is usable and the service is not replaying (#154); `rateLimitRemaining` and the `live.511.ratelimit.remaining` gauge are removed, with `HTTP.RateLimitRemaining` and `Poller.SetRateLimitRemaining` (#159: one number can't describe five keys, and `keyBudget` already has each key's).
  - Env: `NETWORK_PATH`, `TIMETABLES_PATH`, `BART_FEED_URL` (default `https://api.bart.gov/gtfsrt/tripupdate.aspx`; empty switches BART off), `POLL_REGIONAL_TRIPUPDATES`, `POLL_REGIONAL_VEHICLEPOSITIONS`, `POLL_BART`, `SYSTEM_POSITIONS` (default from Task 1's measurement, written as a constant map in `main.go`, e.g. `vta=reported,muni=reported,bart=estimated,ferry=none,rail=none`).
  - Replay: `REPLAY_DIR` defaults to `/data/recorded`, which the Dockerfile now fills from `testdata/bay`.

- [ ] **Step 1: Write the failing tests.**

```go
func TestDefaultCost(t *testing.T)              // DefaultIntervals().RequestsPerHour() == 236
func TestQuota(t *testing.T)                    // Quota(5,60)==270, Quota(4,60)==216, Quota(3,60)==162, Quota(1,60)==54
func TestFitFiveKeys(t *testing.T)              // 270: unchanged
func TestFitFourKeysSlowsRegionalOnly(t *testing.T) // 216: Caltrain's three unchanged; regional positions 79 s, regional trip updates 197 s
func TestFitThreeKeysSwitchesRegionalOff(t *testing.T) // 162: regional both 0; Caltrain's unchanged; cost 152
func TestFitOneKeyStretchesCaltrain(t *testing.T) // 54: trip updates 127 s, positions 169 s, alerts 845 s; regional 0
func TestBARTCostsNothing(t *testing.T)         // changing the BART interval doesn't change RequestsPerHour
func Test429RestsTheKey(t *testing.T)           // Report(k, 429): Next() skips k for 10 min, then returns it; Stats shows it not retired
func Test401StillRetires(t *testing.T)
func TestRefitWhenAKeyRetires(t *testing.T)     // 5 keys → retire one → Health().RequestsPerHour <= 216
func TestHealthDownWithNoKeys(t *testing.T)     // all retired: GET /healthz is 503 with status "down"; in replay it stays 200
func TestHealthHasNoRateLimitRemaining(t *testing.T)
func TestNetworkTopicPublished(t *testing.T)    // replay testdata/bay: /now/network has vehicles for caltrain, bart and vta
func TestConnectionsRoute(t *testing.T)         // /now/connections/millbrae lists bart; /now/connections/nowhere is 404
func TestRegionalOffSaysSo(t *testing.T)        // regional intervals 0: vta's row is stale with Note "No live data right now"; caltrain's vehicles still there
func TestRejectedRegionalKeepsCaltrain(t *testing.T) // a garbage regional body: station/trip/vehicles topics publish as before
func TestNoNetworkFile(t *testing.T)            // Options.Network nil: /now/network is 404, /now/vehicles still 200
```

- [ ] **Step 2: Run and see them fail.** `go test ./internal/server/ ./internal/feed/ ./cmd/live/`
- [ ] **Step 3: Implement.** The poller's `feeds` map and tickers cover all six kinds; `mergeAndPublish` runs Caltrain's merge as now, then `Network` and `Connections`, publishing each topic only when its diff is non-empty. A poll of a kind whose interval is 0 never happens.
- [ ] **Step 4: Guard memory.** Add `func BenchmarkRegionalDecode` over the untrimmed sizes Task 1 measured (pad a recorded frame to that size). In `fly.toml` set `GOMEMLIMIT = "200MiB"` under `[env]`. If the benchmark's peak heap (`go test -bench RegionalDecode -benchmem`, bytes per op) is over **120 MB**, also set `[[vm]] memory = "512mb"` in `fly.toml` and say so, with the monthly cost, at the top of the PR description: the owner decides by merging.
- [ ] **Step 5: Run** `pnpm live:test`. Expected: PASS. Then `pnpm live:dev` and `curl -s localhost:8787/now/network | head -c 600`: vehicles for several systems, `"provenance":"illustrative"`.
- [ ] **Step 6: Commit** `live: publish the network and connections; budget follows the usable keys`

---

### Task 8: Two Caltrain placing fixes

**Files:**
- Modify: `services/live/internal/merge/merge.go`
- Test: `services/live/internal/merge/position_test.go`

- [ ] **Step 1: Write the failing tests.**

```go
// #155: a fresh fix is not overridden by an old copy of the stop times.
func TestFreshFixBeatsOldStopTimes(t *testing.T) // trip updates 4 min old (stale), a fix 20 s old that "contradicts" them: the position served is the fix, Estimated == ""
func TestFixNewerThanStopTimesByOver90s(t *testing.T) // trip updates not stale but 100 s older than the fix: the fix wins
// #156: before its first stop a train is at that station, and says so.
func TestBeforeFirstStopIsAtTheStation(t *testing.T) // estimate before the first departure: Between == [first, first], Fraction 0
func TestAtTheTerminus(t *testing.T)                 // after the last arrival: Between == [last, last], Fraction 0
```

- [ ] **Step 2: Run and see them fail.** `go test ./internal/merge/ -run 'Fresh|Fix|FirstStop|Terminus'`
- [ ] **Step 3: Implement.** `contradicts` returns false when the trip-updates copy is stale or more than 90 s older than the fix. `estimate` at either end of a run returns the same station twice in `Between`. The words are the map's, and the map is M3's: leave `apps/web/src/map/` alone (M3 is replacing it on another branch) and note in the handoff that `between: [a, a]` means "at a".
- [ ] **Step 4: Run** `go test ./internal/merge/`. Expected: PASS, including the existing position tests.
- [ ] **Step 5: Commit** `live: a fresh fix beats old stop times; a train before its first stop is at it`

---

### Task 9: The browser client

**Files:**
- Modify: `packages/data/src/live/views.ts`, `browser.ts`, `fallback.ts`, `packages/data/test/live-views.test.ts` (or the file that tests `views.ts` today), `apps/web/src/lib/positions.ts`, `apps/web/test/positions.test.ts`

**Interfaces:**
- Produces (TypeScript mirrors of Task 5 and 6's JSON, same field names):

```ts
export type PositionSourceKind = "reported" | "estimated" | "timetable";
export interface NetworkStop { station: string; alongM: number; at: string }
export interface NetworkVehicle { id: string; system: SystemId; line: string; alongM: number; reverse?: boolean; asOf: string; source: PositionSourceKind; standing?: string; prev?: NetworkStop; next?: NetworkStop; label?: string; destination?: string; provenance: Provenance }
export interface NetworkSystemStatus { system: SystemId; feed: string; positions: "reported" | "estimated" | "none"; asOf: string | null; stale: boolean; vehicles: number; unplaced?: number; note?: string }
export interface NetworkView extends LiveHeader { everySeconds: number; systems: NetworkSystemStatus[]; vehicles: NetworkVehicle[] }
export interface ConnectionDeparture { line: string; lineName: string; color: string; destination?: string; at: string; source: "live" | "estimated" | "timetable" }
export interface ConnectionSystem { system: SystemId; station: string; name: string; feed: string; stale: boolean; asOf: string | null; departures: ConnectionDeparture[]; note?: string }
export interface ConnectionsView extends LiveHeader { station: string; systems: ConnectionSystem[] }
```

- `Topic`: `"network"` and `` `connections:${stationId}` `` resolve to `{ kind: "network" }` and `{ kind: "connections"; id: string }`; `topicPath` gives `network` and `connections/<id>`; `normalizeView`, `applyPatch` and `applyFreshness` handle both (vehicles patch keyed by `id`; a connections update replaces `systems` whole). `subscribe` gains the two overloads.
- With no live service (`fallback.ts`), `network` is the fixture scenario's Caltrain vehicles as network vehicles (`provenance: "illustrative"`), the other systems' rows `positions: "none"`, `note: "No live data right now"`; `connections:<id>` is the station's connecting systems with no departures and the same note.
- `positionsNote(positions, source, everySeconds?)`: "which reports them about every minute" becomes words from `everySeconds` (under 45: "about every N seconds", N rounded to 5; 45 to 90: "about every minute"; over: "about every N minutes"); without it, "about every minute" as now. `REPORT_INTERVAL` is removed (#161). The `vehicles` view's wire format is unchanged, so its callers pass nothing new; M3 passes `network.everySeconds`.

- [ ] **Step 1: Write the failing tests**: `resolveTopic("connections:millbrae")`; `topicPath`; a `network` snapshot then a patch with one upsert and one remove; a `connections` patch replacing `systems`; the fallback views; `positionsNote` at 30, 60, 79 and 169 seconds ("about every 30 seconds", "about every minute", "about every minute", "about every 3 minutes").
- [ ] **Step 2: Run and see them fail.** `pnpm --filter @caltrip/data test -- live && pnpm --filter @caltrip/web test -- positions`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @caltrip/data check && pnpm --filter @caltrip/web test`. Expected: PASS.
- [ ] **Step 5: Commit** `data: the live client reads the network and connections views`

---

### Task 10: Docs, handoff, verify

**Files:** `services/live/README.md`, `services/live/testdata/README.md`, `docs/live-service.md`, `docs/data.md` › Live, `docs/handoff/live-systems.md`

- [ ] **Step 1: Write them.** The README's intervals table is the six feeds with their cost (236/h), the fit order, and the per-key arithmetic for 5, 4, 3 and 1 keys (#161). The handoff records the open checks this package owns: the regional feed's size and freshness and which operators publish what, and BART's licence.
- [ ] **Step 2: Verify** `pnpm build && pnpm check && pnpm live:test`. Then on the PR's preview nothing should look different (no page reads the new views yet); after the owner merges and `deploy-live` runs, `curl -s https://caltrip-live.fly.dev/healthz` shows six feeds, `requestsPerHour` at or under 240, and `/now/network` has vehicles from at least Caltrain, BART and VTA. Say in the PR that this last check waits for the merge.
- [ ] **Step 3: Commit** `docs: live for every system; handoff`

## Self-check before the PR

- `grep -rn "rateLimitRemaining\|REPORT_INTERVAL" services apps packages docs` returns nothing.
- `git diff main -- services/live/internal/merge/types.go` is empty: Caltrain's wire format did not change.
- The PR closes #153, #154, #155, #156, #159 and #161, and names the temporary workflow trigger as removed.
