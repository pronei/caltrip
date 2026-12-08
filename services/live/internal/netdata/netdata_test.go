package netdata

import (
	"math"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

const testNetwork = "testdata/network.json"

func load(t *testing.T) *Network {
	t.Helper()
	n, err := Load(testNetwork)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func TestLoadMissingFileIsAnError(t *testing.T) {
	if _, err := Load(filepath.Join(t.TempDir(), "network.json")); err == nil {
		t.Fatal("a missing network file loaded")
	}
}

func TestSystemsInFileOrder(t *testing.T) {
	n := load(t)
	if got, want := n.Systems(), []string{"caltrain", "bart", "vta", "ferry"}; !slices.Equal(got, want) {
		t.Errorf("Systems() = %v, want %v", got, want)
	}
	if ls := n.Lines("bart"); len(ls) != 1 || ls[0].ID != "bart:red" || ls[0].System != "bart" {
		t.Errorf("Lines(bart) = %v", ls)
	}
}

func TestLineByRoute(t *testing.T) {
	n := load(t)
	l, ok := n.LineByRoute("BA:Red-S")
	if !ok || l.ID != "bart:red" {
		t.Fatalf("LineByRoute(BA:Red-S) = %v, %v", l, ok)
	}
	if _, ok := n.LineByRoute("SC:22"); ok {
		t.Error("a bus route found a line")
	}
}

func TestStationByStop(t *testing.T) {
	n := load(t)
	for _, id := range []string{"906403", "W40-3", "mtc:millbrae-bart"} {
		s, ok := n.StationIn("bart", id)
		if !ok || s.ID != "bart:millbrae" {
			t.Errorf("StationIn(bart, %q) = %v, %v; want bart:millbrae", id, s, ok)
		}
	}
	// BART's own platform id, which the network file holds beside the regional ones (#189).
	if s, ok := n.StationByStop("W40-3"); !ok || s.ID != "bart:millbrae" {
		t.Errorf("StationByStop(W40-3) = %v, %v", s, ok)
	}
	if s, ok := n.StationByStop("906403"); !ok || s.ID != "bart:millbrae" {
		t.Errorf("StationByStop(906403) = %v, %v", s, ok)
	}
	// A shared parent id: first in the file's order, and each system's own when scoped.
	if s, ok := n.StationByStop("mtc:millbrae-bart"); !ok || s.ID != "millbrae" {
		t.Errorf("StationByStop(mtc:millbrae-bart) = %v, %v; want caltrain's millbrae", s, ok)
	}
	if _, ok := n.StationByStop("SF:99999"); ok {
		t.Error("SF:99999 found a station")
	}
	if _, ok := n.StationIn("vta", "906403"); ok {
		t.Error("a BART stop found a VTA station")
	}
}

func TestStopOn(t *testing.T) {
	n := load(t)
	l, _ := n.LineByRoute("BA:Red-N")
	s, i, ok := n.StopOn(l, "bart:south-sf")
	if !ok || i != 2 || s.AlongM != 4448 {
		t.Errorf("StopOn(south-sf) = %v, %d, %v", s, i, ok)
	}
	if _, _, ok := n.StopOn(l, "palo-alto"); ok {
		t.Error("palo-alto is on the Red line")
	}
}

func TestAtIsClampedToTheLine(t *testing.T) {
	n := load(t)
	l, _ := n.LineByRoute("SC:Blue")
	lon, lat := l.At(-5)
	if lon != l.Shape[0][0] || lat != l.Shape[0][1] {
		t.Errorf("At(-5) = %v,%v; want the start %v", lon, lat, l.Shape[0])
	}
	lon, lat = l.At(l.LengthM + 5)
	if end := l.Shape[len(l.Shape)-1]; lon != end[0] || lat != end[1] {
		t.Errorf("At(LengthM+5) = %v,%v; want the end %v", lon, lat, end)
	}
}

func TestAtHalfwayIsTheMidpoint(t *testing.T) {
	n := load(t)
	l, _ := n.LineByRoute("SC:Blue")              // two points, due north
	lon, lat := l.At(l.Cum()[len(l.Cum())-1] / 2) // the file rounds lengthM to whole metres
	if math.Abs(lon-(-121.90)) > 1e-6 || math.Abs(lat-37.35) > 1e-6 {
		t.Errorf("At(half) = %v,%v; want -121.9,37.35", lon, lat)
	}
}

func TestInterchanges(t *testing.T) {
	n := load(t)
	if got := n.Interchanges("millbrae"); !slices.Equal(got, []string{"bart"}) {
		t.Errorf("Interchanges(millbrae) = %v", got)
	}
	if got := n.Interchanges("palo-alto"); got == nil || len(got) != 0 {
		t.Errorf("Interchanges(palo-alto) = %#v, want empty", got)
	}
	s, ok := n.Near("millbrae", "bart")
	if !ok || s.ID != "bart:millbrae" {
		t.Errorf("Near(millbrae, bart) = %v, %v", s, ok)
	}
}

func TestLineFor(t *testing.T) {
	n := load(t)
	// BART's own feed names no route: the line is the one whose stops hold the trip's, in either order.
	l, ok := n.LineFor("bart", []string{"bart:colma", "bart:south-sf", "bart:millbrae"})
	if !ok || l.ID != "bart:red" {
		t.Errorf("LineFor(northbound list reversed) = %v, %v", l, ok)
	}
	if _, ok := n.LineFor("bart", []string{"bart:millbrae", "vta:a"}); ok {
		t.Error("a list with another system's station found a line")
	}
}

func TestTimetablesNext(t *testing.T) {
	tt, err := LoadTimetables("testdata/network-timetables.json")
	if err != nil {
		t.Fatal(err)
	}
	pt, _ := time.LoadLocation("America/Los_Angeles")
	wed := time.Date(2026, 11, 25, 6, 0, 0, 0, pt)
	got := tt.Next("ferry", "ferry:sf", wed, 2)
	if len(got) != 2 || got[0].At.Hour() != 7 || got[1].At.Hour() != 8 || got[0].Line != "ferry:oa" || got[0].Destination != "ferry:oakland" {
		t.Fatalf("Next(wed 06:00) = %+v", got)
	}
	// The trip's last stop is no departure.
	for _, d := range tt.Next("ferry", "ferry:sf", wed, 10) {
		if d.At.Hour() == 9 {
			t.Errorf("09:30 arrival at ferry:sf listed as a departure: %+v", d)
		}
	}
	// 24:30 on Wednesday's service day is 00:30 on Thursday.
	late := tt.Next("ferry", "ferry:sf", time.Date(2026, 11, 25, 23, 50, 0, 0, pt), 1)
	if len(late) != 1 || !late[0].At.Equal(time.Date(2026, 11, 26, 0, 30, 0, 0, pt)) {
		t.Errorf("Next(wed 23:50) = %+v, want Thu 00:30", late)
	}
	// Saturday runs the weekend trip, not the weekday ones; Friday's 24:30 still counts early on Saturday.
	sat := tt.Next("ferry", "ferry:sf", time.Date(2026, 11, 28, 0, 10, 0, 0, pt), 3)
	if len(sat) != 3 || !sat[0].At.Equal(time.Date(2026, 11, 28, 0, 30, 0, 0, pt)) || sat[1].At.Hour() != 10 || sat[2].At.Day() != 29 {
		t.Errorf("Next(sat 00:10) = %+v", sat)
	}
	// Tomorrow's service day too: after Friday's last, Saturday's first.
	fri := tt.Next("ferry", "ferry:sf", time.Date(2026, 11, 27, 9, 0, 0, 0, pt), 3)
	if len(fri) != 2 || fri[1].At.Day() != 28 || fri[1].At.Hour() != 10 || fri[1].Trip != "SB:sat" {
		t.Errorf("Next(fri 09:00) = %+v, want 00:30 then Saturday 10:00", fri)
	}
	if got := tt.Next("bart", "bart:millbrae", wed, 4); len(got) != 0 {
		t.Errorf("BART has no timetable, got %+v", got)
	}
}

func TestMissingTimetablesAreEmpty(t *testing.T) {
	tt, err := LoadTimetables(filepath.Join(t.TempDir(), "none.json"))
	if err != nil {
		t.Fatal(err)
	}
	if got := tt.Next("ferry", "ferry:sf", time.Now(), 4); len(got) != 0 {
		t.Errorf("got %v", got)
	}
}

func TestRealNetworkLoads(t *testing.T) {
	n, err := Load("../../../../packages/data/generated/network.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := n.LineByRoute("BA:Red-S"); !ok {
		t.Error("BA:Red-S not found")
	}
	// BART's own platform id is in the real file, beside the regional ones.
	s, ok := n.StationByStop("W40-3")
	if !ok || s.System != "bart" || s.Name == "" {
		t.Errorf("W40-3 = %v, %v", s, ok)
	}
	for _, l := range n.Lines("bart") {
		if math.Abs(l.LengthM-l.measured()) > 5 {
			t.Errorf("%s: lengthM %v, shape measures %v", l.ID, l.LengthM, l.measured())
		}
	}
}
