// Package netview builds the two views of every system the map draws: the
// network (every train: which line, how far along, how fresh, where its
// position came from, its next stop) and connections (the next departures of
// each system a Caltrain station connects to). It reads the network file,
// Caltrain's merged state and the regional and BART feeds; Caltrain's own
// views don't change.
package netview

import (
	"time"

	"github.com/pronei/caltrip/services/live/internal/merge"
)

// Where a vehicle's position came from.
const (
	SourceReported  = "reported"  // the operator's own position
	SourceEstimated = "estimated" // placed from the operator's expected stop times
	SourceTimetable = "timetable" // placed from the published timetable
)

// What a system's feed gives for placing its trains.
const (
	PositionsReported  = "reported"
	PositionsEstimated = "estimated"
	PositionsNone      = "none"
)

// NoLiveData is a silent system's row.
const NoLiveData = "No live data right now"

// StopAt is a stop on the vehicle's line.
type StopAt struct {
	Station string    `json:"station"`
	AlongM  float64   `json:"alongM"`
	At      time.Time `json:"at"` // when the train left it (prev) or is expected at it (next)
}

// Vehicle is one train on one line.
type Vehicle struct {
	ID          string           `json:"id"` // Caltrain: the train number; others "<system>:<trip id>"
	System      string           `json:"system"`
	Line        string           `json:"line"`
	AlongM      float64          `json:"alongM"`
	Reverse     bool             `json:"reverse,omitempty"` // travelling toward the line's start
	AsOf        time.Time        `json:"asOf"`              // when AlongM was true
	Source      string           `json:"source"`            // reported | estimated | timetable
	Standing    string           `json:"standing,omitempty"`
	Prev        *StopAt          `json:"prev,omitempty"` // absent until the trip has been seen to pass a stop
	Next        *StopAt          `json:"next,omitempty"`
	Label       string           `json:"label,omitempty"` // Caltrain: "Local 150"
	Destination string           `json:"destination,omitempty"`
	Provenance  merge.Provenance `json:"provenance"` // live | schedule | illustrative
}

// SystemStatus is one system's row: how fresh its feed is and what it gives.
type SystemStatus struct {
	System    string     `json:"system"`
	Feed      string     `json:"feed"`      // "511" | "bart" | "replay"
	Positions string     `json:"positions"` // reported | estimated | none
	AsOf      *time.Time `json:"asOf"`
	Stale     bool       `json:"stale"`
	Vehicles  int        `json:"vehicles"`
	Unplaced  int        `json:"unplaced,omitempty"` // left out: unknown stop, or more than OffLineMax from their line
	// How often its feed is fetched now; absent when the budget has switched it off.
	EverySeconds float64 `json:"everySeconds,omitempty"`
	Note         string  `json:"note,omitempty"`
	// The next timetabled departure when the view has none of the system's vehicles (no positions from 511 right now); only for systems with a timetable (ferry, rail).
	NextAt *time.Time `json:"nextAt,omitempty"`
}

// NetworkView is the payload of /now/network and the snapshot of /sse/network.
type NetworkView struct {
	merge.Header                // follows the regional positions feed
	EverySeconds float64        `json:"everySeconds"` // how often Caltrain's positions are fetched now (#161); each row has its own
	Systems      []SystemStatus `json:"systems"`      // every system in the file, in its order
	Vehicles     []Vehicle      `json:"vehicles"`     // sorted by ID
}

// NetworkPatch: vehicles keyed by ID; systems whole when any changed.
type NetworkPatch struct {
	merge.Header
	EverySeconds float64                 `json:"everySeconds"`
	Systems      []SystemStatus          `json:"systems,omitempty"`
	Vehicles     *merge.Changes[Vehicle] `json:"vehicles,omitempty"`
}

// OffLineMax is how far from its line a reported position may lie and still
// be placed on it.
const OffLineMax = 400.0 // metres

// Input is what one build reads.
type Input struct {
	Now      time.Time
	Replay   bool
	Caltrain *merge.State // nil before the first Caltrain merge
	// nil until a good copy arrives
	RegionalTrips, RegionalVehicles, BARTTrips *merge.Feed
	Every                                      time.Duration            // how often Caltrain's positions are fetched
	Intervals                                  map[string]time.Duration // per system, how often its feed is fetched (0: off)
	Positions                                  map[string]string        // per system: reported | estimated | none
	Notes                                      map[string]string        // per system, shown on its row
}

// DefaultPositions is what each system's feed gives, from the measurement in
// docs/handoff/live-systems-measurement.md.
var DefaultPositions = map[string]string{
	"vta":   PositionsReported,
	"muni":  PositionsReported,
	"bart":  PositionsEstimated,
	"ferry": PositionsReported,
	"rail":  PositionsReported,
}
