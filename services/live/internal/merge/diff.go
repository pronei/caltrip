package merge

import (
	"bytes"
	"encoding/json"
)

// Event types on the SSE streams.
const (
	EventSnapshot  = "snapshot"  // full view; replaces whatever the client holds
	EventPatch     = "patch"     // upserts and removals by key, plus the header
	EventFreshness = "freshness" // only asOf / stale changed (and, on station and trip streams, alertsAsOf / alertsStale)
)

// Changes lists items added or changed (whole) and keys removed.
type Changes[T any] struct {
	Upsert []T      `json:"upsert,omitempty"`
	Remove []string `json:"remove,omitempty"`
}

func (c *Changes[T]) empty() bool { return c == nil || (len(c.Upsert) == 0 && len(c.Remove) == 0) }

// StationPatch: departures are keyed by train number (one train passes a
// station at most once inside the window), alerts by id.
type StationPatch struct {
	Header
	Station    string              `json:"station"`
	Departures *Changes[Departure] `json:"departures,omitempty"`
	Alerts     *Changes[Alert]     `json:"alerts,omitempty"`
	AlertsFreshness
}

// ViewFreshness is the freshness event of a station or trip stream: the
// header and the alerts part's own freshness (#158).
type ViewFreshness struct {
	Header
	AlertsFreshness
}

// TripPatch: stops are keyed by station id. Position is present when it
// changed and null when the train no longer reports one.
type TripPatch struct {
	Header
	Train    string             `json:"train"`
	Status   string             `json:"status,omitempty"`
	Stops    *Changes[TripStop] `json:"stops,omitempty"`
	Position json.RawMessage    `json:"position,omitempty"`
	Alerts   *Changes[Alert]    `json:"alerts,omitempty"`
	AlertsFreshness
}

// VehiclesPatch: vehicles are keyed by train number. A train that stops
// reporting is removed.
type VehiclesPatch struct {
	Header
	Vehicles *Changes[VehiclePosition] `json:"vehicles,omitempty"`
}

// AlertsPatch: the line's alerts, keyed by id.
type AlertsPatch struct {
	Header
	Alerts *Changes[Alert] `json:"alerts,omitempty"`
}

// Event is one message for one topic, before it gets an id.
type Event struct {
	Type string
	Data any
}

// DiffStation returns the event that takes a client from old to new, or
// false when nothing at all changed. A nil old means the topic is new.
func DiffStation(old, new *StationView) (Event, bool) {
	if old == nil {
		return Event{EventSnapshot, new}, true
	}
	p := StationPatch{Header: new.Header, Station: new.Station, AlertsFreshness: new.AlertsFreshness}
	p.Departures = diffKeyed(old.Departures, new.Departures, func(d Departure) string { return d.Train })
	p.Alerts = diffKeyed(old.Alerts, new.Alerts, func(a Alert) string { return a.ID })
	return finishView(old.Header, new.Header, old.AlertsFreshness, new.AlertsFreshness, p, p.Departures.empty() && p.Alerts.empty())
}

// DiffTrip is DiffStation for trips. A change of run (service date) is a
// snapshot: the stops are a different day's.
func DiffTrip(old, new *TripView) (Event, bool) {
	if old == nil || old.ServiceDate != new.ServiceDate || old.RunsToday != new.RunsToday || len(old.Stops) != len(new.Stops) {
		return Event{EventSnapshot, new}, true
	}
	p := TripPatch{Header: new.Header, Train: new.Train, AlertsFreshness: new.AlertsFreshness}
	if old.Status != new.Status {
		p.Status = new.Status
	}
	p.Stops = diffKeyed(old.Stops, new.Stops, func(s TripStop) string { return s.StationID })
	p.Alerts = diffKeyed(old.Alerts, new.Alerts, func(a Alert) string { return a.ID })
	if ob, nb := mustJSON(old.Position), mustJSON(new.Position); !bytes.Equal(ob, nb) {
		p.Position = nb
	}
	return finishView(old.Header, new.Header, old.AlertsFreshness, new.AlertsFreshness, p, p.Status == "" && p.Stops.empty() && p.Alerts.empty() && p.Position == nil)
}

// DiffVehicles is DiffStation for the map's vehicles stream.
func DiffVehicles(old, new *VehiclesView) (Event, bool) {
	if old == nil {
		return Event{EventSnapshot, new}, true
	}
	p := VehiclesPatch{Header: new.Header}
	p.Vehicles = diffKeyed(old.Vehicles, new.Vehicles, func(v VehiclePosition) string { return v.Train })
	return finish(old.Header, new.Header, p, p.Vehicles.empty())
}

// DiffAlerts is DiffStation for the line-wide alerts stream.
func DiffAlerts(old, new *AlertsView) (Event, bool) {
	if old == nil {
		return Event{EventSnapshot, new}, true
	}
	p := AlertsPatch{Header: new.Header}
	p.Alerts = diffKeyed(old.Alerts, new.Alerts, func(a Alert) string { return a.ID })
	return finish(old.Header, new.Header, p, p.Alerts.empty())
}

func finish(oldH, newH Header, patch any, unchanged bool) (Event, bool) {
	if !unchanged {
		return Event{EventPatch, patch}, true
	}
	if headerEqual(oldH, newH) {
		return Event{}, false
	}
	return Event{EventFreshness, newH}, true
}

// finishView is finish for station and trip streams, whose alerts carry their
// own freshness: when neither the header nor the alerts' freshness changed
// there is no event, else a freshness event with both.
func finishView(oldH, newH Header, oldA, newA AlertsFreshness, patch any, unchanged bool) (Event, bool) {
	if !unchanged {
		return Event{EventPatch, patch}, true
	}
	if headerEqual(oldH, newH) && alertsFreshnessEqual(oldA, newA) {
		return Event{}, false
	}
	return Event{EventFreshness, ViewFreshness{newH, newA}}, true
}

func alertsFreshnessEqual(a, b AlertsFreshness) bool {
	if a.AlertsStale != b.AlertsStale || (a.AlertsAsOf == nil) != (b.AlertsAsOf == nil) {
		return false
	}
	return a.AlertsAsOf == nil || a.AlertsAsOf.Equal(*b.AlertsAsOf)
}

func headerEqual(a, b Header) bool {
	if a.Stale != b.Stale || a.Source != b.Source || (a.AsOf == nil) != (b.AsOf == nil) {
		return false
	}
	return a.AsOf == nil || a.AsOf.Equal(*b.AsOf)
}

// diffKeyed compares by JSON encoding, which is what the client sees.
func diffKeyed[T any](old, new []T, key func(T) string) *Changes[T] {
	before := make(map[string][]byte, len(old))
	for _, x := range old {
		before[key(x)] = mustJSON(x)
	}
	c := &Changes[T]{}
	seen := make(map[string]bool, len(new))
	for _, x := range new {
		k := key(x)
		seen[k] = true
		if b, ok := before[k]; !ok || !bytes.Equal(b, mustJSON(x)) {
			c.Upsert = append(c.Upsert, x)
		}
	}
	for _, x := range old {
		if k := key(x); !seen[k] {
			c.Remove = append(c.Remove, k)
		}
	}
	if c.empty() {
		return nil
	}
	return c
}

func mustJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err) // only our own plain structs reach here
	}
	return b
}

// DiffKeyed is the keyed diff of the views here, for views built elsewhere
// (internal/netview): nil when nothing changed.
func DiffKeyed[T any](old, new []T, key func(T) string) *Changes[T] { return diffKeyed(old, new, key) }

// Finish is the event for a patch: the patch when anything changed, else a
// freshness event when only the header did, else none.
func Finish(oldH, newH Header, patch any, unchanged bool) (Event, bool) {
	return finish(oldH, newH, patch, unchanged)
}
