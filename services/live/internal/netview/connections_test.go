package netview

import (
	"encoding/json"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"

	"github.com/pronei/caltrip/services/live/internal/merge"
)

// t0 is 09:00 on Friday 27 November in California. Every stop time is made up.

// fromMillbrae is a northbound BART trip leaving Millbrae (W40-3) after d.
func fromMillbrae(trip string, d time.Duration) *gtfs.FeedEntity {
	return tripUpdate(trip, "", stop{"W40-3", d, 30 * time.Second}, stop{"W30-1", d + 3*time.Minute, 20 * time.Second}, stop{"W10-1", d + 9*time.Minute, 0})
}

func millbrae(t *testing.T, in Input) ConnectionSystem {
	t.Helper()
	v := builder(t).Connections(in)["millbrae"]
	if v == nil || len(v.Systems) != 1 || v.Systems[0].System != "bart" {
		t.Fatalf("millbrae: %+v", v)
	}
	return v.Systems[0]
}

func TestNextFourSoonestFirst(t *testing.T) {
	in := bartInput(t0,
		fromMillbrae("5", 25*time.Minute), fromMillbrae("1", 5*time.Minute), fromMillbrae("3", 15*time.Minute),
		fromMillbrae("2", 10*time.Minute), fromMillbrae("4", 20*time.Minute))
	s := millbrae(t, in)
	if len(s.Departures) != 4 {
		t.Fatalf("%d departures", len(s.Departures))
	}
	for i, d := range s.Departures {
		// departs 30 s after it arrives
		if want := t0.Add(time.Duration(i+1)*5*time.Minute + 30*time.Second); !d.At.Equal(want) {
			t.Errorf("departure %d at %s, want %s", i, d.At, want)
		}
	}
	d := s.Departures[0]
	if d.Line != "bart:red" || d.LineName != "Red" || d.Color != "#ff0000" || d.Destination != "Colma" || d.Source != "estimated" || d.Provenance != merge.FromLive {
		t.Errorf("departure %+v", d)
	}
	if s.Station != "bart:millbrae" || s.Name != "Millbrae" || s.Feed != "bart" || s.Stale || s.AsOf == nil {
		t.Errorf("system %+v", s)
	}
}

func TestPastDeparturesAreDropped(t *testing.T) {
	in := bartInput(t0, fromMillbrae("gone", -5*time.Minute), fromMillbrae("soon", 5*time.Minute))
	in.Now = t0.Add(time.Minute)
	s := millbrae(t, in)
	if len(s.Departures) != 1 || !s.Departures[0].At.After(in.Now) {
		t.Errorf("departures %+v", s.Departures)
	}
}

func TestATrainEndingHereIsNoDeparture(t *testing.T) {
	south := tripUpdate("9", "", stop{"W30-2", 2 * time.Minute, 20 * time.Second}, stop{"W40-3", 6 * time.Minute, 0})
	s := millbrae(t, bartInput(t0, south))
	if len(s.Departures) != 0 {
		t.Errorf("a train terminating at Millbrae listed as leaving it: %+v", s.Departures)
	}
}

func TestAnyPlatformOfTheStationCounts(t *testing.T) {
	// BART's own platform id and the regional id of the same station.
	other := tripUpdate("7", "", stop{"906403", 8 * time.Minute, 30 * time.Second}, stop{"W10-1", 17 * time.Minute, 0})
	s := millbrae(t, bartInput(t0, fromMillbrae("6", 4*time.Minute), other))
	if len(s.Departures) != 2 {
		t.Errorf("departures %+v", s.Departures)
	}
}

func ferryAt(t *testing.T, in Input) ConnectionSystem {
	t.Helper()
	v := builder(t).Connections(in)["san-francisco"]
	if v == nil || len(v.Systems) != 1 || v.Systems[0].System != "ferry" {
		t.Fatalf("san-francisco: %+v", v)
	}
	return v.Systems[0]
}

func TestFerryFallsBackToItsTimetable(t *testing.T) {
	in := input(t0.Add(10 * time.Second))
	in.RegionalTrips = fresh(message(t0), t0)
	s := ferryAt(t, in)
	// After 09:00 Friday: Friday's 24:30 (00:30 Saturday), then Saturday's 10:00.
	if len(s.Departures) != 2 {
		t.Fatalf("departures %+v", s.Departures)
	}
	for _, d := range s.Departures {
		if d.Source != "timetable" || d.Line != "ferry:oa" || d.Destination != "Oakland" || d.Provenance != merge.FromSchedule {
			t.Errorf("departure %+v", d)
		}
	}
	if s.Station != "ferry:sf" || s.Note != "" {
		t.Errorf("system %+v", s)
	}
}

func TestFerryLiveReplacesItsTimetableTrip(t *testing.T) {
	in := input(t0.Add(10 * time.Second))
	// The 24:30 trip, live and five minutes late.
	in.RegionalTrips = fresh(message(t0, tripUpdate("SB:late", "SB:OA",
		stop{"7210", 15*time.Hour + 35*time.Minute, 0}, stop{"7209", 16*time.Hour + 5*time.Minute, 0})), t0)
	s := ferryAt(t, in)
	if len(s.Departures) != 2 || s.Departures[0].Source != "live" || s.Departures[1].Source != "timetable" {
		t.Errorf("departures %+v", s.Departures)
	}
}

func TestBARTSilentHasNoRows(t *testing.T) {
	s := millbrae(t, input(t0))
	// The words are the page's (#240): the row says only that it is stale, with no note.
	if !s.Stale || s.Note != "" || len(s.Departures) != 0 || s.Departures == nil {
		t.Errorf("system %+v", s)
	}
}

func TestStationWithNoConnections(t *testing.T) {
	v := builder(t).Connections(input(t0))
	pa := v["palo-alto"]
	if pa == nil {
		t.Fatal("no view for palo-alto")
	}
	b, _ := json.Marshal(pa)
	var raw map[string]any
	json.Unmarshal(b, &raw)
	if s, ok := raw["systems"].([]any); !ok || len(s) != 0 {
		t.Errorf("palo-alto systems = %s", b)
	}
	if len(v) != 4 {
		t.Errorf("%d views, want one per Caltrain station (4)", len(v))
	}
}

func TestConnectionsReplayIsIllustrative(t *testing.T) {
	in := bartInput(t0, fromMillbrae("1", 5*time.Minute))
	in.Replay = true
	v := builder(t).Connections(in)["millbrae"]
	if v.Source != "replay" || v.Systems[0].Feed != "replay" || v.Systems[0].Departures[0].Provenance != merge.FromIllustrative {
		t.Errorf("view %+v", v)
	}
}

func TestDiffConnections(t *testing.T) {
	b := builder(t)
	in := bartInput(t0, fromMillbrae("1", 5*time.Minute), fromMillbrae("2", 10*time.Minute))
	first := b.Connections(in)["millbrae"]
	if ev, ok := DiffConnections(nil, first); !ok || ev.Type != merge.EventSnapshot {
		t.Fatalf("first: %v", ev)
	}
	if _, ok := DiffConnections(first, b.Connections(in)["millbrae"]); ok {
		t.Error("nothing changed, but an event")
	}
	in.Now = t0.Add(6 * time.Minute) // the first has gone
	in.BARTTrips.AsOf = in.Now.Add(-10 * time.Second)
	next := b.Connections(in)["millbrae"]
	ev, ok := DiffConnections(first, next)
	if !ok || ev.Type != merge.EventPatch {
		t.Fatalf("after one left: %v %v", ev, ok)
	}
	if p := ev.Data.(ConnectionsPatch); len(p.Systems) != 1 || len(p.Systems[0].Departures) != 1 || p.Station != "millbrae" {
		t.Errorf("patch %+v", p)
	}
}
