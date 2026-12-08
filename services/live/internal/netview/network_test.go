package netview

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/netdata"
	"github.com/pronei/caltrip/services/live/internal/place"
)

// The test network (../netdata/testdata/network.json), metres along each line:
// caltrain  san-francisco 0, millbrae 20015, burlingame 23351, palo-alto 40030 (due south)
// bart:red  bart:millbrae 0 (W40-3), bart:san-bruno 2224 (W30-*), bart:south-sf 4448 (W20-*), bart:colma 8896 (W10-*) (due north)
// vta:blue  vta:a 0 (64001), vta:b 5560 (64002), vta:c 11120 (64003) (due north along lon -121.9)
// ferry:oa  ferry:sf 0 (7210), ferry:oakland 7908 (7209)
//
// Every delay and stop time below is made up for the tests.

var t0 = time.Date(2026, 11, 27, 17, 0, 0, 0, time.UTC)

func builder(t *testing.T) *Builder {
	t.Helper()
	n, err := netdata.Load("../netdata/testdata/network.json")
	if err != nil {
		t.Fatal(err)
	}
	tt, err := netdata.LoadTimetables("../netdata/testdata/network-timetables.json")
	if err != nil {
		t.Fatal(err)
	}
	return NewBuilder(n, tt)
}

func ts(t time.Time) *uint64 { u := uint64(t.Unix()); return &u }

func message(at time.Time, es ...*gtfs.FeedEntity) *gtfs.FeedMessage {
	v := "2.0"
	return &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: &v, Timestamp: ts(at)}, Entity: es}
}

func fresh(m *gtfs.FeedMessage, at time.Time) *merge.Feed {
	return &merge.Feed{Msg: m, AsOf: at, Every: time.Minute}
}

// stop is a stop time update with arrival and departure dwell seconds apart.
type stop struct {
	id        string
	arr, dwel time.Duration // from t0
}

func tripUpdate(trip, route string, stops ...stop) *gtfs.FeedEntity {
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: &trip}}
	if route != "" {
		tu.Trip.RouteId = &route
	}
	for _, s := range stops {
		id := s.id
		a, d := t0.Add(s.arr).Unix(), t0.Add(s.arr+s.dwel).Unix()
		tu.StopTimeUpdate = append(tu.StopTimeUpdate, &gtfs.TripUpdate_StopTimeUpdate{
			StopId:    &id,
			Arrival:   &gtfs.TripUpdate_StopTimeEvent{Time: &a},
			Departure: &gtfs.TripUpdate_StopTimeEvent{Time: &d},
		})
	}
	id := trip
	return &gtfs.FeedEntity{Id: &id, TripUpdate: tu}
}

func position(trip, route string, lon, lat float64) *gtfs.FeedEntity {
	lo, la := float32(lon), float32(lat)
	id := "v-" + trip
	return &gtfs.FeedEntity{Id: &id, Vehicle: &gtfs.VehiclePosition{
		Trip:      &gtfs.TripDescriptor{TripId: &trip, RouteId: &route},
		Position:  &gtfs.Position{Longitude: &lo, Latitude: &la},
		Timestamp: ts(t0),
	}}
}

// metres east of a longitude at a latitude
func east(lon, lat, m float64) float64 {
	return lon + m/netdata.Distance([2]float64{lon, lat}, [2]float64{lon + 1, lat})
}

var positions = map[string]string{"vta": "reported", "bart": "estimated", "ferry": "none"}

func input(now time.Time) Input {
	return Input{Now: now, Every: time.Minute, Positions: positions}
}

func vehicle(v *NetworkView, id string) *Vehicle {
	for i := range v.Vehicles {
		if v.Vehicles[i].ID == id {
			return &v.Vehicles[i]
		}
	}
	return nil
}

func system(v *NetworkView, id string) SystemStatus {
	for _, s := range v.Systems {
		if s.System == id {
			return s
		}
	}
	return SystemStatus{}
}

func near(t *testing.T, what string, got, want, tol float64) {
	t.Helper()
	if math.IsNaN(got) || math.Abs(got-want) > tol {
		t.Errorf("%s = %.1f, want %.1f ± %.1f", what, got, want, tol)
	}
}

func caltrainState(pos merge.VehiclePosition) *merge.State {
	at := t0
	h := merge.Header{AsOf: &at, Source: "511"}
	exp := t0.Add(2 * time.Minute)
	sched := func(m int) time.Time { return t0.Add(time.Duration(m) * time.Minute) }
	return &merge.State{
		Header:    h,
		Positions: []merge.VehiclePosition{pos},
		Vehicles:  &merge.VehiclesView{Header: h, Vehicles: []merge.VehiclePosition{pos}},
		Trips: map[string]*merge.TripView{"150": {Header: h, Train: "150", Service: "local", Direction: "sb", Stops: []merge.TripStop{
			{StationID: "san-francisco", ScheduledAt: sched(-30), Status: "departed"},
			{StationID: "millbrae", ScheduledAt: sched(-3), Status: "departed"},
			{StationID: "burlingame", ScheduledAt: sched(1), ExpectedAt: &exp, Status: "upcoming"},
			{StationID: "palo-alto", ScheduledAt: sched(20), Status: "upcoming"},
		}}},
	}
}

func TestCaltrainFromMergedState(t *testing.T) {
	b := builder(t)
	in := input(t0.Add(10 * time.Second))
	in.Caltrain = caltrainState(merge.VehiclePosition{Train: "150", Service: "local", Direction: "sb",
		Between: [2]string{"millbrae", "burlingame"}, Fraction: 0.5, AsOf: t0, Provenance: merge.FromLive})
	v := b.Network(in)
	c := vehicle(v, "150")
	if c == nil {
		t.Fatalf("no 150 in %+v", v.Vehicles)
	}
	near(t, "AlongM", c.AlongM, (20015+23351)/2.0, 1)
	if c.System != "caltrain" || c.Line != "caltrain" || c.Source != "reported" || c.Label != "Local 150" || c.Reverse {
		t.Errorf("vehicle %+v", c)
	}
	if c.Next == nil || c.Next.Station != "burlingame" || !c.Next.At.Equal(t0.Add(2*time.Minute)) || c.Next.AlongM != 23351 {
		t.Errorf("next %+v", c.Next)
	}
	if c.Prev == nil || c.Prev.Station != "millbrae" || !c.Prev.At.Equal(t0.Add(-3*time.Minute)) {
		t.Errorf("prev %+v", c.Prev)
	}
	if c.Destination != "Palo Alto" || c.Provenance != merge.FromLive || !c.AsOf.Equal(t0) {
		t.Errorf("vehicle %+v", c)
	}
	if s := system(v, "caltrain"); s.Stale || s.Vehicles != 1 || s.Positions != "reported" || s.Feed != "511" {
		t.Errorf("caltrain row %+v", s)
	}
}

func TestCaltrainEstimatedAndTimetable(t *testing.T) {
	b := builder(t)
	in := input(t0.Add(10 * time.Second))
	in.Caltrain = caltrainState(merge.VehiclePosition{Train: "150", Service: "local", Direction: "sb",
		Between: [2]string{"millbrae", "burlingame"}, AsOf: t0, Provenance: merge.FromLive, Estimated: merge.EstimatedFromStopTimes})
	if c := vehicle(b.Network(in), "150"); c == nil || c.Source != "estimated" || c.AlongM != 20015 {
		t.Errorf("estimated: %+v", c)
	}
	in.Caltrain = caltrainState(merge.VehiclePosition{Train: "150", Service: "local", Direction: "sb",
		Between: [2]string{"millbrae", "millbrae"}, AsOf: t0, Provenance: merge.FromSchedule})
	c := vehicle(b.Network(in), "150")
	if c == nil || c.Source != "timetable" || c.Standing != "millbrae" || c.AlongM != 20015 {
		t.Errorf("timetable, at millbrae: %+v", c)
	}
}

func vtaInput(off float64, extra ...*gtfs.FeedEntity) Input {
	in := input(t0.Add(10 * time.Second))
	in.RegionalVehicles = fresh(message(t0, append([]*gtfs.FeedEntity{position("SC:3001", "SC:Blue", east(-121.9, 37.35, off), 37.35)}, extra...)...), t0)
	in.RegionalTrips = fresh(message(t0, tripUpdate("SC:3001", "SC:Blue", stop{"64003", 5 * time.Minute, 30 * time.Second})), t0)
	return in
}

func TestReportedPositionOnItsLine(t *testing.T) {
	v := builder(t).Network(vtaInput(30))
	c := vehicle(v, "vta:SC:3001")
	if c == nil {
		t.Fatalf("no vta vehicle in %+v", v.Vehicles)
	}
	near(t, "AlongM", c.AlongM, 5560, 3)
	if c.Source != "reported" || c.Line != "vta:blue" || c.Reverse || c.Prev != nil {
		t.Errorf("vehicle %+v", c)
	}
	if c.Next == nil || c.Next.Station != "vta:c" || c.Next.AlongM != 11120 || !c.Next.At.Equal(t0.Add(5*time.Minute)) {
		t.Errorf("next %+v", c.Next)
	}
	if s := system(v, "vta"); s.Vehicles != 1 || s.Unplaced != 0 || s.Stale || s.Positions != "reported" {
		t.Errorf("vta row %+v", s)
	}
}

func TestPositionFarFromItsLineIsLeftOut(t *testing.T) {
	v := builder(t).Network(vtaInput(900))
	if c := vehicle(v, "vta:SC:3001"); c != nil {
		t.Errorf("placed %+v", c)
	}
	if s := system(v, "vta"); s.Unplaced != 1 || s.Vehicles != 0 {
		t.Errorf("vta row %+v", s)
	}
}

func TestUnknownRouteIsLeftOut(t *testing.T) {
	v := builder(t).Network(vtaInput(30, position("SC:9001", "SC:22", -121.95, 37.35)))
	if len(v.Vehicles) != 1 {
		t.Errorf("vehicles %+v", v.Vehicles)
	}
	if s := system(v, "vta"); s.Unplaced != 0 {
		t.Errorf("a bus counted as unplaced: %+v", s)
	}
}

func bartInput(at time.Time, es ...*gtfs.FeedEntity) Input {
	in := input(at.Add(10 * time.Second))
	in.BARTTrips = fresh(message(at, es...), at)
	return in
}

func TestUnknownStopIsLeftOut(t *testing.T) {
	v := builder(t).Network(bartInput(t0, tripUpdate("9001", "", stop{"X99-1", time.Minute, 20 * time.Second}, stop{"W10-1", 5 * time.Minute, 20 * time.Second})))
	if len(v.Vehicles) != 0 {
		t.Errorf("vehicles %+v", v.Vehicles)
	}
	if s := system(v, "bart"); s.Unplaced != 1 {
		t.Errorf("bart row %+v", s)
	}
}

// northbound: san-bruno at +60 s, south-sf at +180 s, colma at +400 s; 20 s dwell
var northbound = []stop{{"W30-1", 60 * time.Second, 20 * time.Second}, {"W20-1", 180 * time.Second, 20 * time.Second}, {"W10-1", 400 * time.Second, 20 * time.Second}}

func TestBARTFirstSeenApproachesWithNoPrev(t *testing.T) {
	v := builder(t).Network(bartInput(t0, tripUpdate("1965474", "", northbound...)))
	c := vehicle(v, "bart:1965474")
	if c == nil {
		t.Fatalf("no BART vehicle in %+v", v.Vehicles)
	}
	if c.Prev != nil || c.Next == nil || c.Next.Station != "bart:san-bruno" {
		t.Fatalf("prev %+v next %+v", c.Prev, c.Next)
	}
	if c.AlongM >= c.Next.AlongM || c.AlongM < 0 {
		t.Errorf("AlongM %.0f, not short of the next stop at %.0f", c.AlongM, c.Next.AlongM)
	}
	// Paced by the next segment: 2,224 m from leaving san-bruno (+80 s) to reaching south-sf (+180 s).
	near(t, "AlongM", c.AlongM, 2224-60*2224/100.0, 1)
	if c.Source != "estimated" || c.Line != "bart:red" || c.Reverse || c.Destination != "Colma" || !c.AsOf.Equal(t0) {
		t.Errorf("vehicle %+v", c)
	}
}

func TestBARTAfterPassingAStop(t *testing.T) {
	b := builder(t)
	b.Network(bartInput(t0, tripUpdate("1965474", "", northbound...)))
	at := t0.Add(120 * time.Second)
	v := b.Network(bartInput(at, tripUpdate("1965474", "", northbound[1:]...)))
	c := vehicle(v, "bart:1965474")
	if c == nil || c.Prev == nil {
		t.Fatalf("vehicle %+v", c)
	}
	if c.Prev.Station != "bart:san-bruno" || !c.Prev.At.Equal(t0.Add(80*time.Second)) || c.Next.Station != "bart:south-sf" {
		t.Errorf("prev %+v next %+v", c.Prev, c.Next)
	}
	near(t, "AlongM", c.AlongM, place.Between(2224, t0.Add(80*time.Second), 4448, t0.Add(180*time.Second), at), 0.5)
}

func TestBARTStandingAtAStop(t *testing.T) {
	at := t0.Add(65 * time.Second) // arrived at san-bruno at +60 s, leaves at +80 s
	v := builder(t).Network(bartInput(at, tripUpdate("1965474", "", northbound...)))
	c := vehicle(v, "bart:1965474")
	if c == nil || c.Standing != "bart:san-bruno" || c.AlongM != 2224 {
		t.Errorf("vehicle %+v", c)
	}
}

func TestReverseDirection(t *testing.T) {
	south := []stop{{"W20-2", 60 * time.Second, 20 * time.Second}, {"W30-2", 180 * time.Second, 20 * time.Second}, {"W40-3", 300 * time.Second, 0}}
	v := builder(t).Network(bartInput(t0, tripUpdate("1965500", "", south...)))
	c := vehicle(v, "bart:1965500")
	if c == nil || !c.Reverse || c.Next.Station != "bart:south-sf" {
		t.Fatalf("vehicle %+v", c)
	}
	if c.AlongM <= 4448 || c.AlongM > 8896 {
		t.Errorf("AlongM %.0f: southbound toward south-sf (4,448) it should be north of it, short of colma", c.AlongM)
	}
	if c.Destination != "Millbrae" {
		t.Errorf("destination %q", c.Destination)
	}
}

func TestBARTDownOthersUp(t *testing.T) {
	v := builder(t).Network(vtaInput(30))
	s := system(v, "bart")
	if !s.Stale || s.Vehicles != 0 || s.Note != "No live data right now" || s.Feed != "bart" {
		t.Errorf("bart row %+v", s)
	}
	if vehicle(v, "vta:SC:3001") == nil {
		t.Error("vta's vehicle went with BART's feed")
	}
}

func TestRegionalDownBARTUp(t *testing.T) {
	in := bartInput(t0, tripUpdate("1965474", "", northbound...))
	v := builder(t).Network(in)
	if s := system(v, "vta"); !s.Stale || s.Vehicles != 0 || s.Note == "" {
		t.Errorf("vta row %+v", s)
	}
	if s := system(v, "bart"); s.Stale || s.Vehicles != 1 {
		t.Errorf("bart row %+v", s)
	}
	// A stale copy is as good as none.
	in.RegionalVehicles = fresh(message(t0.Add(-time.Hour), position("SC:3001", "SC:Blue", -121.9, 37.35)), t0.Add(-time.Hour))
	if s := system(builder(t).Network(in), "vta"); !s.Stale || s.Vehicles != 0 {
		t.Errorf("stale vta row %+v", s)
	}
}

func TestSystemWithNoPositions(t *testing.T) {
	in := vtaInput(30)
	in.Notes = map[string]string{"ferry": "Ferries aren't placed yet"}
	v := builder(t).Network(in)
	s := system(v, "ferry")
	if s.Positions != "none" || s.Note != "Ferries aren't placed yet" || s.Vehicles != 0 {
		t.Errorf("ferry row %+v", s)
	}
	if len(v.Systems) != 4 || v.Systems[0].System != "caltrain" || v.Systems[3].System != "ferry" {
		t.Errorf("systems %+v", v.Systems)
	}
}

func TestReplayIsIllustrative(t *testing.T) {
	in := vtaInput(30)
	in.Replay = true
	in.BARTTrips = fresh(message(t0, tripUpdate("1965474", "", northbound...)), t0)
	v := builder(t).Network(in)
	if v.Source != "replay" || len(v.Vehicles) != 2 {
		t.Fatalf("view %+v", v)
	}
	for _, s := range v.Systems {
		if s.Feed != "replay" {
			t.Errorf("%s feed %q", s.System, s.Feed)
		}
	}
	for _, c := range v.Vehicles {
		if c.Provenance != merge.FromIllustrative {
			t.Errorf("%s provenance %q", c.ID, c.Provenance)
		}
	}
}

func TestDiffNetwork(t *testing.T) {
	b := builder(t)
	in := vtaInput(30)
	in.BARTTrips = fresh(message(t0, tripUpdate("1965474", "", northbound...)), t0)
	first := b.Network(in)
	if ev, ok := DiffNetwork(nil, first); !ok || ev.Type != merge.EventSnapshot {
		t.Fatalf("first: %v %v", ev, ok)
	}
	if _, ok := DiffNetwork(first, b.Network(in)); ok {
		t.Error("nothing changed, but an event")
	}
	moved := vtaInput(30)
	moved.RegionalVehicles.Msg.Entity[0].Vehicle.Position.Latitude = ptr(float32(37.36))
	next := b.Network(moved)
	ev, ok := DiffNetwork(first, next)
	if !ok || ev.Type != merge.EventPatch {
		t.Fatalf("moved: %v %v", ev, ok)
	}
	p := ev.Data.(NetworkPatch)
	if p.Vehicles == nil || len(p.Vehicles.Upsert) != 1 || p.Vehicles.Upsert[0].ID != "vta:SC:3001" || len(p.Vehicles.Remove) != 1 || p.Vehicles.Remove[0] != "bart:1965474" {
		t.Errorf("patch %+v", p.Vehicles)
	}
	if b, _ := json.Marshal(p); !strings.Contains(string(b), `"everySeconds":60`) {
		t.Errorf("patch JSON %s", b)
	}
}

func ptr[T any](v T) *T { return &v }

func TestBayRecording(t *testing.T) {
	const dir = "../../testdata/bay"
	n, err := netdata.Load("../../../../packages/data/generated/network.json")
	if err != nil {
		t.Fatal(err)
	}
	b := NewBuilder(n, nil)
	frames, _ := filepath.Glob(filepath.Join(dir, "*"))
	sort.Strings(frames)
	seen := map[string]bool{}
	for _, f := range frames {
		read := func(k feed.Kind) *merge.Feed {
			raw, err := os.ReadFile(filepath.Join(f, string(k)+".pb"))
			if err != nil {
				return nil
			}
			m, err := feed.Decode(raw)
			if err != nil {
				t.Fatalf("%s %s: %v", f, k, err)
			}
			at := time.Unix(int64(m.GetHeader().GetTimestamp()), 0)
			return &merge.Feed{Msg: m, AsOf: at, Every: time.Minute}
		}
		in := Input{Every: time.Minute, Replay: true, Positions: DefaultPositions,
			RegionalTrips: read(feed.RegionalTripUpdates), RegionalVehicles: read(feed.RegionalVehiclePositions), BARTTrips: read(feed.BARTTripUpdates)}
		if in.RegionalVehicles != nil {
			in.Now = in.RegionalVehicles.AsOf.Add(5 * time.Second)
		}
		v := b.Network(in)
		for _, c := range v.Vehicles {
			seen[c.System] = true
			// A train with no stop left behind is placed only inside the segment before its next stop.
			if c.Source == SourceEstimated && c.Prev == nil && c.Standing == "" && c.Next != nil && c.Next.At.Sub(c.AsOf) > 15*time.Minute {
				t.Errorf("%s: %s placed with its next stop %s away and no stop left", f, c.ID, c.Next.At.Sub(c.AsOf))
			}
			var line *netdata.Line
			for _, l := range n.Lines(c.System) {
				if l.ID == c.Line {
					line = l
				}
			}
			if line == nil || c.AlongM < 0 || c.AlongM > line.LengthM+1 {
				t.Errorf("%s: %s at %.0f on %q", f, c.ID, c.AlongM, c.Line)
			}
		}
	}
	if !seen["bart"] || !seen["vta"] {
		t.Errorf("systems with vehicles: %v", seen)
	}

}

// Review finding: BART lists trips up to 90 min before they run. A trip that
// hasn't reached the stop before its next one can't be placed between them:
// it is left out, never parked at a station it hasn't reached.
func TestBARTNotYetStartedIsLeftOut(t *testing.T) {
	cases := map[string][]stop{
		// Starts at Millbrae (the line's start) in an hour: nothing before it to approach from.
		"first stop an hour away": {{"W40-3", time.Hour, 30 * time.Second}, {"W30-1", time.Hour + 3*time.Minute, 20 * time.Second}},
		// Due at South San Francisco in 30 min, at a pace that puts it far behind San Bruno.
		"further back than the stop before": {{"W20-1", 30 * time.Minute, 20 * time.Second}, {"W10-1", 35 * time.Minute, 0}},
		// One stop listed and no way to tell the direction.
		"direction unknown": {{"W30-1", 12 * time.Minute, 20 * time.Second}},
	}
	for name, stops := range cases {
		t.Run(name, func(t *testing.T) {
			v := builder(t).Network(bartInput(t0, tripUpdate("9", "", stops...)))
			if c := vehicle(v, "bart:9"); c != nil {
				t.Errorf("placed %+v", c)
			}
		})
	}
}

// A stop the feed still lists as passed is the stop the train left, even on the first sight of the trip.
func TestBARTPassedStopListedIsPrev(t *testing.T) {
	at := t0.Add(120 * time.Second)
	v := builder(t).Network(bartInput(at, tripUpdate("1965474", "", northbound...)))
	c := vehicle(v, "bart:1965474")
	if c == nil || c.Prev == nil || c.Prev.Station != "bart:san-bruno" || !c.Prev.At.Equal(t0.Add(80*time.Second)) {
		t.Fatalf("vehicle %+v", c)
	}
	near(t, "AlongM", c.AlongM, place.Between(2224, t0.Add(80*time.Second), 4448, t0.Add(180*time.Second), at), 0.5)
}

// #161: everySeconds is how often Caltrain's positions are fetched (what the positions sentence describes),
// and each row says its own feed's; a feed the budget switched off says nothing.
func TestEverySecondsPerSystem(t *testing.T) {
	in := vtaInput(30)
	in.Every = 169 * time.Second
	in.Intervals = map[string]time.Duration{"caltrain": 169 * time.Second, "bart": 30 * time.Second, "vta": 0}
	v := builder(t).Network(in)
	if v.EverySeconds != 169 {
		t.Errorf("everySeconds %v, want Caltrain's 169", v.EverySeconds)
	}
	if c, b, vt := system(v, "caltrain"), system(v, "bart"), system(v, "vta"); c.EverySeconds != 169 || b.EverySeconds != 30 || vt.EverySeconds != 0 {
		t.Errorf("rows: caltrain %v, bart %v, vta %v", c.EverySeconds, b.EverySeconds, vt.EverySeconds)
	}
}

// quietFerries is every feed fresh and the ferries reported, with nothing on any line: a healthy ferry row with no
// boats. `extra` goes into the regional positions feed.
func quietFerries(now time.Time, extra ...*gtfs.FeedEntity) Input {
	in := Input{Now: now, Every: time.Minute, Positions: map[string]string{"vta": "reported", "bart": "estimated", "ferry": "reported"}}
	at := now.Add(-10 * time.Second)
	in.RegionalVehicles = fresh(message(at, extra...), at)
	in.RegionalTrips = fresh(message(at), at)
	in.BARTTrips = fresh(message(at), at)
	return in
}

func TestNextAtForAQuietTimetabledSystem(t *testing.T) {
	// Tuesday 03:10 Pacific: Monday's 24:30 has sailed; the first sailing from any terminal is 07:00 from San Francisco.
	now := time.Date(2026, 12, 1, 3, 10, 0, 0, time.FixedZone("PST", -8*3600))
	v := builder(t).Network(quietFerries(now))
	ferry := system(v, "ferry")
	// The page calls a system quiet (on, no positions from 511 right now) by exactly these: not stale, an asOf, positions not "none",
	// no vehicles. Pinned here against what the builder sends for a healthy ferry row with no boats.
	if ferry.Stale || ferry.AsOf == nil || ferry.Positions == PositionsNone || ferry.Vehicles != 0 {
		t.Fatalf("quiet ferry row %+v", ferry)
	}
	want := time.Date(2026, 12, 1, 15, 0, 0, 0, time.UTC)
	if ferry.NextAt == nil || !ferry.NextAt.Equal(want) || !ferry.NextAt.After(now) {
		t.Fatalf("ferry nextAt %v, want %v", ferry.NextAt, want)
	}
	b, _ := json.Marshal(ferry)
	if !strings.Contains(string(b), `"nextAt":"2026-12-01T15:00:00Z"`) {
		t.Errorf("ferry row on the wire: %s", b)
	}
	for _, sys := range []string{"bart", "vta"} {
		s := system(v, sys)
		b, _ := json.Marshal(s)
		if s.NextAt != nil || strings.Contains(string(b), "nextAt") {
			t.Errorf("%s has no timetable, so no nextAt: %s", sys, b)
		}
	}
}

func TestNoNextAtWhileSomethingRuns(t *testing.T) {
	now := time.Date(2026, 12, 1, 3, 10, 0, 0, time.FixedZone("PST", -8*3600))
	boat := position("SB:x", "SB:OA", -122.35, 37.795)
	boat.Vehicle.Timestamp = ts(now.Add(-10 * time.Second))
	ferry := system(builder(t).Network(quietFerries(now, boat)), "ferry")
	if ferry.Vehicles != 1 || ferry.NextAt != nil {
		t.Errorf("ferry with a boat running %+v", ferry)
	}
}
