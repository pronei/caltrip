package schedule

import (
	"testing"
	"time"
)

func load(t *testing.T) *Schedule {
	t.Helper()
	s, err := Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestTrain526(t *testing.T) {
	s := load(t)
	tr, ok := s.TrainByNumber("526")
	if !ok || tr.Service != "express" || tr.Direction != "sb" {
		t.Fatalf("526 = %+v", tr)
	}
	// The published weekday times in docs/data.md.
	want := map[string]string{"san-francisco": "18:20", "22nd-street": "18:24", "south-san-francisco": "18:32",
		"millbrae": "18:38", "san-mateo": "18:43", "hillsdale": "18:46", "redwood-city": "18:53", "palo-alto": "18:59"}
	for st, dep := range want {
		i := tr.StopIndex(st)
		if i < 0 || tr.Stops[i].Departs != dep {
			t.Errorf("526 at %s: index %d, want %s", st, i, dep)
		}
	}
	d := s.ServiceDay(time.Date(2026, 10, 22, 18, 0, 0, 0, s.Location))
	_, dep := s.StopTimes(tr, tr.StopIndex("palo-alto"), d)
	if dep.Format("2006-01-02 15:04 MST") != "2026-10-22 18:59 PDT" {
		t.Errorf("526 at Palo Alto on 2026-10-22: %s", dep)
	}
}

func TestRunsOn(t *testing.T) {
	s := load(t)
	tr, _ := s.TrainByNumber("526")
	day := func(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, s.Location) }
	cases := []struct {
		d    time.Time
		want bool
	}{
		{day(2026, 10, 22), true},  // Thursday
		{day(2026, 10, 24), false}, // Saturday
		{day(2026, 11, 26), false}, // Thanksgiving: removed from weekday service
		{day(2027, 3, 1), false},   // after the calendar ends
	}
	for _, c := range cases {
		if got := s.RunsOn(tr, c.d); got != c.want {
			t.Errorf("526 on %s = %v", c.d.Format("Mon 2006-01-02"), got)
		}
	}
}

func TestStationForStop(t *testing.T) {
	s := load(t)
	for stop, want := range map[string]string{"70171": "palo-alto", "70172": "palo-alto", "palo-alto": "palo-alto", "70262": "san-jose-diridon", "SMT-01-NB": "san-mateo"} {
		if got, ok := s.StationForStop(stop); !ok || got != want {
			t.Errorf("stop %s → %q", stop, got)
		}
	}
	if _, ok := s.StationForStop("99999"); ok {
		t.Error("unknown stop resolved")
	}
}

// Holiday trips ("M101") print as their regular train's number, as in
// packages/data. Both are kept; their calendars never overlap.
func TestHolidayTwins(t *testing.T) {
	s := load(t)
	ts := s.TrainsByNumber("101")
	if len(ts) != 2 || ts[0].TripID != "101" || ts[1].TripID != "M101" {
		t.Fatalf("101 → %d trains", len(ts))
	}
	if tr, ok := s.TrainByTrip("M101"); !ok || tr.Number != "101" {
		t.Errorf("M101 → %+v", tr)
	}
	for d := time.Date(2026, 10, 1, 0, 0, 0, 0, s.Location); d.Year() == 2026; d = d.AddDate(0, 0, 1) {
		if s.RunsOn(ts[0], d) && s.RunsOn(ts[1], d) {
			t.Errorf("101 and M101 both run on %s", d.Format("2006-01-02"))
		}
	}
	if len(s.Numbers()) >= len(s.Trains) {
		t.Errorf("%d numbers for %d trains: twins not grouped", len(s.Numbers()), len(s.Trains))
	}
}

func TestPastMidnight(t *testing.T) {
	if m, err := ParseHHMM("24:38"); err != nil || m != 24*60+38 {
		t.Fatalf("24:38 → %d, %v", m, err)
	}
	if FormatHHMM(24*60+38) != "00:38" {
		t.Errorf("format wraps: %s", FormatHHMM(24*60+38))
	}
	s := load(t)
	d := time.Date(2026, 10, 23, 0, 0, 0, 0, s.Location)
	if got := s.At(d, 24*60+38); got.Format("2006-01-02 15:04") != "2026-10-24 00:38" {
		t.Errorf("24:38 on the 23rd = %s", got)
	}
}

func TestParseRejects(t *testing.T) {
	for _, bad := range []string{
		`{}`,
		`{"stations":[{"id":"a"},{"id":"b"}],"trains":[{"stops":[{"stationId":"a","departs":"8:00"},{"stationId":"b","departs":"8:10"}]}]}`,
		`{"stations":[{"id":"a"}],"trains":[{"number":"1","stops":[{"stationId":"a","departs":"8:00"},{"stationId":"b","departs":"8:10"}]}]}`,
		`{"stations":[{"id":"a"},{"id":"b"}],"trains":[{"number":"1","stops":[{"stationId":"a","departs":"8"},{"stationId":"b","departs":"8:10"}]}]}`,
	} {
		if _, err := Parse([]byte(bad)); err == nil {
			t.Errorf("parsed %s", bad)
		}
	}
}
