package history

import (
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"

	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
)

// line is a three-stop line with two trains every day, its ids the fixture's
// own: 100 in the morning (08:00, 08:10, 08:20) and 901 late at night, across
// midnight (23:40, 23:55, 00:10 the next morning).
func line(t *testing.T) *schedule.Schedule {
	t.Helper()
	every := [7]bool{true, true, true, true, true, true, true}
	s, err := schedule.FromFile(&schedule.File{
		Stations: []schedule.Station{
			{ID: "a", Name: "A", Lat: 37.30, Lon: -121.90, Platforms: map[string]string{"nb": "a-nb"}},
			{ID: "b", Name: "B", Lat: 37.35, Lon: -121.95, Platforms: map[string]string{"nb": "b-nb"}},
			{ID: "c", Name: "C", Lat: 37.40, Lon: -122.00, Platforms: map[string]string{"nb": "c-nb"}},
		},
		Calendars: map[string]schedule.Calendar{"daily": {Days: every, Start: "20260101", End: "20271231"}},
		Trains: []schedule.Train{
			{Number: "100", TripID: "100", CalendarID: "daily", Service: "local", Direction: "nb",
				Stops: []schedule.Stop{{StationID: "a", Departs: "08:00"}, {StationID: "b", Departs: "08:10"}, {StationID: "c", Departs: "08:20"}}},
			{Number: "901", TripID: "901", CalendarID: "daily", Service: "local", Direction: "nb",
				Stops: []schedule.Stop{{StationID: "a", Departs: "23:40"}, {StationID: "b", Departs: "23:55"}, {StationID: "c", Departs: "24:10"}}},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func pt(t *testing.T, s *schedule.Schedule, v string) time.Time {
	t.Helper()
	at, err := time.ParseInLocation("2006-01-02 15:04", v, s.Location)
	if err != nil {
		t.Fatal(err)
	}
	return at
}

// upd is one stop's prediction in a test copy: the station and the predicted
// arrival.
type upd struct {
	station string
	at      time.Time
	skipped bool
}

// copyOf is a trip-updates copy published at asOf, about one trip.
func copyOf(asOf time.Time, trip string, cancelled bool, us ...upd) *merge.Feed {
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String(trip)}}
	if cancelled {
		tu.Trip.ScheduleRelationship = gtfs.TripDescriptor_CANCELED.Enum()
	}
	for _, u := range us {
		su := &gtfs.TripUpdate_StopTimeUpdate{StopId: proto.String(u.station + "-nb"),
			Arrival: &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(u.at.Unix())}}
		if u.skipped {
			su.ScheduleRelationship = gtfs.TripUpdate_StopTimeUpdate_SKIPPED.Enum()
			su.Arrival = nil
		}
		tu.StopTimeUpdate = append(tu.StopTimeUpdate, su)
	}
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(asOf.Unix()))},
		Entity: []*gtfs.FeedEntity{{Id: proto.String(trip), TripUpdate: tu}}}
	return &merge.Feed{Msg: m, AsOf: asOf}
}

// see merges a copy at its own time and hands it to the keeper, as the
// poller does.
func see(k *Keeper, s *schedule.Schedule, now func() time.Time, f *merge.Feed) {
	st := merge.Merge(s, merge.Input{Now: now(), Trips: f})
	k.Observe(st.AsOf, st.Trips)
}

type fixedClock struct{ t time.Time }

func (c *fixedClock) now() time.Time { return c.t }

func newKeeper(s *schedule.Schedule, c *fixedClock, store Store) *Keeper {
	return New(Options{Store: store, Location: s.Location, Now: c.now})
}

func run(t *testing.T, k *Keeper, date, train string) *Run {
	t.Helper()
	for _, d := range k.Days() {
		if d.Date == date {
			return d.Trains[train]
		}
	}
	return nil
}

func TestLatenessIsTheLastPredictionBeforeTheLastStop(t *testing.T) {
	s := line(t)
	c := &fixedClock{}
	k := newKeeper(s, c, nil)
	step := func(at string, us ...upd) {
		c.t = pt(t, s, at)
		see(k, s, c.now, copyOf(c.t, "100", false, us...))
	}
	step("2026-12-08 08:05", upd{station: "b", at: pt(t, s, "2026-12-08 08:12")}, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")})
	step("2026-12-08 08:15", upd{station: "c", at: pt(t, s, "2026-12-08 08:27")})
	// Made after the time it predicts (the train had got there): not a prediction of it.
	step("2026-12-08 08:28", upd{station: "c", at: pt(t, s, "2026-12-08 08:24")})
	step("2026-12-08 08:30", upd{station: "c", at: pt(t, s, "2026-12-08 08:29")})

	r := run(t, k, "2026-12-08", "100")
	if r == nil || r.LateSec == nil || *r.LateSec != 7*60 {
		t.Fatalf("100's lateness = %+v, want 7 min from the 08:15 copy", r)
	}
	if !r.PredictedAt.Equal(pt(t, s, "2026-12-08 08:15")) || !r.Done(c.t) || r.OnTime() {
		t.Errorf("run = %+v, done %v, on time %v; want predicted at 08:15, done, late", r, r.Done(c.t), r.OnTime())
	}
}

func TestWorstIsEachStopsLastPrediction(t *testing.T) {
	s := line(t)
	c := &fixedClock{}
	k := newKeeper(s, c, nil)
	step := func(at string, us ...upd) {
		c.t = pt(t, s, at)
		see(k, s, c.now, copyOf(c.t, "100", false, us...))
	}
	// B is first predicted 9 min late, then 8 just before; C 4.
	step("2026-12-08 08:01", upd{station: "b", at: pt(t, s, "2026-12-08 08:19")}, upd{station: "c", at: pt(t, s, "2026-12-08 08:30")})
	step("2026-12-08 08:17", upd{station: "b", at: pt(t, s, "2026-12-08 08:18")}, upd{station: "c", at: pt(t, s, "2026-12-08 08:24")})
	c.t = pt(t, s, "2026-12-08 08:25")
	r := run(t, k, "2026-12-08", "100")
	if r == nil || r.WorstSec == nil || *r.WorstSec != 8*60 || *r.LateSec != 4*60 {
		t.Fatalf("100 = %+v, want worst 8 min (B's last prediction), late 4", r)
	}
}

func TestOnTimeIsUnderSixMinutes(t *testing.T) {
	for _, c := range []struct {
		sec  int
		want bool
	}{{-120, true}, {0, true}, {5*60 + 59, true}, {6 * 60, false}, {11 * 60, false}} {
		r := &Run{LateSec: &c.sec}
		if r.OnTime() != c.want {
			t.Errorf("%d s late: on time %v, want %v", c.sec, r.OnTime(), c.want)
		}
	}
}

func TestARunAcrossMidnightIsTheDayItStarted(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 00:05")}
	k := newKeeper(s, c, nil)
	see(k, s, c.now, copyOf(c.t, "901", false, upd{station: "c", at: pt(t, s, "2026-12-08 00:13")}))
	c.t = pt(t, s, "2026-12-08 00:20")
	if r := run(t, k, "2026-12-07", "901"); r == nil || *r.LateSec != 3*60 || !r.Done(c.t) {
		t.Fatalf("901 on Dec 7 = %+v, want 3 min late, done", r)
	}
	if r := run(t, k, "2026-12-08", "901"); r != nil {
		t.Errorf("901 recorded on Dec 8 too: %+v", r)
	}
}

func TestCancelledIsCancelledNotLate(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 07:30")}
	k := newKeeper(s, c, nil)
	see(k, s, c.now, copyOf(c.t, "100", true))
	r := run(t, k, "2026-12-08", "100")
	if r == nil || !r.Cancelled || r.LateSec != nil || !r.Done(c.t) || r.OnTime() {
		t.Fatalf("cancelled 100 = %+v", r)
	}
}

func TestLastStopSkippedIsCancelled(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	k := newKeeper(s, c, nil)
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "b", at: pt(t, s, "2026-12-08 08:12")}, upd{station: "c", skipped: true}))
	if r := run(t, k, "2026-12-08", "100"); r == nil || !r.Cancelled {
		t.Fatalf("100 terminated at B = %+v, want cancelled", r)
	}
}

func TestUnobservedTrainIsNotRecorded(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	k := newKeeper(s, c, nil)
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:21")}))
	c.t = pt(t, s, "2026-12-08 23:59")
	// 901 ran today in the timetable, and 511 never said a word about it.
	see(k, s, c.now, copyOf(c.t, "nothing", false))
	for _, d := range k.Days() {
		if _, ok := d.Trains["901"]; ok {
			t.Fatalf("901 recorded on %s without being seen live", d.Date)
		}
	}
	if len(k.Days()) != 1 || len(k.Days()[0].Trains) != 1 {
		t.Errorf("days = %+v, want one day with 100", k.Days())
	}
}

func TestTheSameCopyIsFoldedOnce(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	k := newKeeper(s, c, nil)
	f := copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:21")})
	see(k, s, c.now, f)
	v := k.ver
	c.t = c.t.Add(15 * time.Second) // a refresh between polls merges the same copy again
	see(k, s, c.now, f)
	if k.ver != v {
		t.Errorf("the same copy changed the record again")
	}
}

func TestAnOlderCopyIsIgnored(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:10")}
	k := newKeeper(s, c, nil)
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:22")}))
	// A replay looping back to an earlier recording.
	c.t = pt(t, s, "2026-12-08 08:02")
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:30")}))
	if r := run(t, k, "2026-12-08", "100"); *r.LateSec != 2*60 {
		t.Errorf("late = %d s, want 120 from the newer copy", *r.LateSec)
	}
}

func TestLatenessWithADwellMatchesTheMerge(t *testing.T) {
	// A stop with a published dwell (arrives 08:08, departs 08:10) that 511
	// predicts only an arrival for is measured against the arrival, as the
	// merge's minutes are.
	exp := time.Date(2026, 12, 8, 8, 11, 0, 0, time.UTC)
	five := 3
	s := merge.TripStop{Departs: "08:10", Arrives: "08:08", ScheduledAt: time.Date(2026, 12, 8, 8, 10, 0, 0, time.UTC), ExpectedAt: &exp, DelayMinutes: &five}
	if got := lateness(s); got != 3*60 {
		t.Errorf("lateness = %d s, want 180", got)
	}
	one := 1
	s.DelayMinutes = &one // 511 predicted the departure: measured against 08:10
	if got := lateness(s); got != 60 {
		t.Errorf("lateness = %d s, want 60", got)
	}
}
