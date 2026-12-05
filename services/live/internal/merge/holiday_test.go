package merge

import (
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"

	"github.com/pronei/caltrip/services/live/internal/schedule"
)

// Issue #208. On a holiday-modified day (the day after Thanksgiving, Christmas
// Eve) Caltrain runs a calendar with only added dates, whose trips are the
// regular trains' numbers under "M" trip ids ("M137"), while the weekday
// calendar removes the day. 511 still names the trip by its regular id ("137",
// no start_date), so realtime has to reach the run of that number that is on.

// twinSchedule is a three-stop line with train 137 twice: trip "137" on a
// weekday calendar that removes Friday 2026-11-27, and trip "M137" on a
// calendar that only adds that day. The ids are the fixture's own.
func twinSchedule(t *testing.T) *schedule.Schedule {
	t.Helper()
	weekdays := [7]bool{true, true, true, true, true, false, false}
	stops := []schedule.Stop{{StationID: "a", Departs: "14:00"}, {StationID: "b", Departs: "14:10"}, {StationID: "c", Departs: "14:20"}}
	s, err := schedule.FromFile(&schedule.File{
		Stations: []schedule.Station{
			{ID: "a", Name: "A", Lat: 37.30, Lon: -121.90, Platforms: map[string]string{"nb": "a-nb", "sb": "a-sb"}},
			{ID: "b", Name: "B", Lat: 37.35, Lon: -121.95, Platforms: map[string]string{"nb": "b-nb", "sb": "b-sb"}},
			{ID: "c", Name: "C", Lat: 37.40, Lon: -122.00, Platforms: map[string]string{"nb": "c-nb", "sb": "c-sb"}},
		},
		Calendars: map[string]schedule.Calendar{
			"weekday":    {Days: weekdays, Start: "20260101", End: "20271231", Removed: []string{"20261127"}},
			"added-only": {Added: []string{"20261127"}},
		},
		Trains: []schedule.Train{
			{Number: "137", TripID: "137", CalendarID: "weekday", Service: "local", Direction: "nb", Stops: stops},
			{Number: "137", TripID: "M137", CalendarID: "added-only", Service: "local", Direction: "nb", Stops: stops},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// positionFeed builds a VehiclePositions feed in code: trip at fraction f
// from station a to station b, fixed at asOf.
func positionFeed(s *schedule.Schedule, asOf time.Time, trip, a, b string, f float64) *Feed {
	sa, _ := s.Station(a)
	sb, _ := s.Station(b)
	lat, lon := sa.Lat+(sb.Lat-sa.Lat)*f, sa.Lon+(sb.Lon-sa.Lon)*f
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(asOf.Unix()))},
		Entity: []*gtfs.FeedEntity{{Id: proto.String(trip), Vehicle: &gtfs.VehiclePosition{
			Trip:      &gtfs.TripDescriptor{TripId: proto.String(trip)},
			Position:  &gtfs.Position{Latitude: proto.Float32(float32(lat)), Longitude: proto.Float32(float32(lon))},
			Timestamp: proto.Uint64(uint64(asOf.Unix())),
		}}}}
	return &Feed{Msg: m, AsOf: asOf}
}

// check137 asserts that 511's trip "137" reached train 137's run on day: its
// position is placed, and its stop at station carries the expected time
// (delayMin late, invented for the test) as live.
func check137(t *testing.T, st *State, day, station string, delayMin int) {
	t.Helper()
	v := st.Trips["137"]
	if v == nil || !v.RunsToday || v.ServiceDate != day {
		t.Fatalf("trip 137: %+v", v)
	}
	got := stop(v, station)
	if got.Provenance != FromLive || got.DelayMinutes == nil || *got.DelayMinutes != delayMin {
		t.Errorf("137 at %s = %s, want 511's time, +%d", station, mustJSON(got), delayMin)
	}
	if d, ok := departure(st.Stations[station], "137"); !ok || d.Provenance != FromLive {
		t.Errorf("departure of 137 from %s = %+v (found %v), want live", station, d, ok)
	}
	if len(st.Positions) != 1 || st.Positions[0].Train != "137" {
		t.Errorf("positions = %s, want train 137 placed", mustJSON(st.Positions))
	}
	if v.Position == nil {
		t.Errorf("trip 137 has no position")
	}
}

func TestAddedOnlyTwinTakes511sTrip(t *testing.T) {
	s := twinSchedule(t)
	for _, day := range []string{
		"2026-11-27", // the added date: M137 runs, 137 doesn't
		"2026-11-25", // an ordinary Wednesday: 137 runs, M137 doesn't
	} {
		t.Run(day, func(t *testing.T) {
			now := la(t, day+" 14:05")
			tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("137")},
				StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{stu("b-nb", la(t, day+" 14:13")), stu("c-nb", la(t, day+" 14:23"))}}
			st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu), Vehicles: positionFeed(s, now, "137", "a", "b", 0.5)})
			check137(t, st, day, "b", 3)
		})
	}
}

// The schedule's other added-date days, with the real published schedule:
// 511 names the trip "137" and the run that is on gets its times.
func TestAddedDateDays(t *testing.T) {
	s := loadSchedule(t)
	for _, day := range []string{"2026-12-24", "2027-01-27"} {
		t.Run(day, func(t *testing.T) {
			now := la(t, day+" 14:14")
			// 137 northbound, Mountain View at 14:16 by the timetable; +3 is invented.
			tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("137")},
				StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{
					stu("70211", la(t, day+" 14:19")), // Mountain View northbound
					stu("70201", la(t, day+" 14:22")), // San Antonio northbound
				}}
			st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu), Vehicles: positionFeed(s, now, "137", "sunnyvale", "mountain-view", 0.5)})
			check137(t, st, day, "mountain-view", 3)
		})
	}
}

// The daytime recording (Friday 2026-11-27, the day after Thanksgiving): every
// Caltrain vehicle 511 reports is placed, and 137 carries 511's times.
func TestDaytimeRecordingPlacesCaltrain(t *testing.T) {
	s := loadSchedule(t)
	for _, in := range recordedIn(t, "bay") {
		st := Merge(s, in)
		if n := len(in.Vehicles.Msg.GetEntity()); n < 7 || len(st.Positions) != n {
			t.Errorf("%s: %d positions for %d vehicles", in.Now, len(st.Positions), n)
		}
		live := 0
		for _, x := range st.Trips["137"].Stops {
			if x.Provenance == FromLive {
				live++
			}
		}
		if live == 0 {
			t.Errorf("%s: trip 137 has no stop from 511", in.Now)
		}
	}
}
