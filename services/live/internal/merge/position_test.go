package merge

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

// Issue #122: on Tuesday 2026-11-17 at 8:44 PM train 162 (San Francisco 8:25
// PM, southbound) was leaving San Bruno. 511's trip updates, 30 s old, still
// listed every stop from San Francisco with the times below, so the train had
// left South San Francisco and was due at San Bruno 8:42. Its vehicle
// position, polled every 5 min and timestamped 8:39:15 by the vehicle, put it
// between San Francisco and 22nd Street, fraction 0.023. These feeds are
// built in code from the values the live service served that minute; the
// Millbrae time is made up for the test (the report doesn't give it).

// tripUpdates162 lists 162's stops as 511 did that evening, from `from` on.
func tripUpdates162(t *testing.T, from int) *gtfs.TripUpdate {
	t.Helper()
	all := []*gtfs.TripUpdate_StopTimeUpdate{
		stu("70012", la(t, "2026-11-17 20:25")), // San Francisco
		stu("70022", la(t, "2026-11-17 20:29")), // 22nd Street
		stu("70032", la(t, "2026-11-17 20:33")), // Bayshore
		stu("70042", la(t, "2026-11-17 20:39")), // South San Francisco
		stu("70052", la(t, "2026-11-17 20:42")), // San Bruno
		stu("70062", la(t, "2026-11-17 20:45")), // Millbrae (made up)
	}
	return &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("162")}, StopTimeUpdate: all[from:]}
}

// vehicleFeed builds a VehiclePositions feed in code with one train at
// fraction f from station a to station b, as the vehicle reported it at fix.
func vehicleFeed(t *testing.T, asOf, fix time.Time, trip, a, b string, f float64) *Feed {
	t.Helper()
	s := loadSchedule(t)
	sa, _ := s.Station(a)
	sb, _ := s.Station(b)
	lat, lon := sa.Lat+(sb.Lat-sa.Lat)*f, sa.Lon+(sb.Lon-sa.Lon)*f
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(asOf.Unix()))},
		Entity: []*gtfs.FeedEntity{{Id: proto.String(trip), Vehicle: &gtfs.VehiclePosition{
			Trip:      &gtfs.TripDescriptor{TripId: proto.String(trip)},
			Position:  &gtfs.Position{Latitude: proto.Float32(float32(lat)), Longitude: proto.Float32(float32(lon)), Bearing: proto.Float32(160)},
			Timestamp: proto.Uint64(uint64(fix.Unix())),
		}}}}
	return &Feed{Msg: m, AsOf: asOf, Every: 5 * time.Minute}
}

func TestPositionBehindDepartedStopIsEstimated(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:44")
	tripsAt := now.Add(-30 * time.Second)
	fix := la(t, "2026-11-17 20:39").Add(15 * time.Second)
	vehicles := vehicleFeed(t, fix.Add(15*time.Second), fix, "162", "san-francisco", "22nd-street", 0.023)

	// 511 still listing the stops it has passed (as it did), and 511 having
	// dropped them: either way the point is four stops behind.
	for name, from := range map[string]int{"passed stops listed": 0, "passed stops dropped": 4} {
		t.Run(name, func(t *testing.T) {
			st := Merge(s, Input{Now: now, Trips: tripFeed(tripsAt, tripUpdates162(t, from)), Vehicles: vehicles})
			p := st.Trips["162"].Position
			if p == nil {
				t.Fatal("162 has no position")
			}
			// At 8:43:30 (the trip updates' time) it had left San Bruno at 8:42
			// and was due at Millbrae at 8:45: half way.
			if p.Estimated != EstimatedFromStopTimes || p.Between != [2]string{"san-bruno", "millbrae"} || p.Fraction != 0.5 {
				t.Errorf("162 position = %+v, want estimated from stop times, half way from San Bruno to Millbrae", p)
			}
			if !p.AsOf.Equal(tripsAt) || p.Bearing != nil || p.Provenance != FromLive {
				t.Errorf("162 estimate asOf %v bearing %v provenance %s; want the trip updates' time, no bearing, live", p.AsOf, p.Bearing, p.Provenance)
			}
			sbr, _ := s.Station("san-bruno")
			mil, _ := s.Station("millbrae")
			if d := distanceM(p.Lat, p.Lon, (sbr.Lat+mil.Lat)/2, (sbr.Lon+mil.Lon)/2); d > 1 {
				t.Errorf("162 estimate at %v,%v is %.0f m from half way between the stations", p.Lat, p.Lon, d)
			}
			if len(st.Positions) != 1 || !jsonEqual(t, st.Positions[0], *p) || !jsonEqual(t, st.Vehicles.Vehicles, st.Positions) {
				t.Errorf("vehicles view %s, trip position %s", mustJSONString(t, st.Vehicles.Vehicles), mustJSONString(t, p))
			}
			if !strings.Contains(mustJSONString(t, p), `"estimated":"stop-times"`) {
				t.Errorf("wire position %s lacks estimated", mustJSONString(t, p))
			}
		})
	}
}

func TestPositionAgreeingWithStopUpdatesIsKept(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:44")
	fix := la(t, "2026-11-17 20:41").Add(30 * time.Second)
	vehicles := vehicleFeed(t, fix.Add(15*time.Second), fix, "162", "south-san-francisco", "san-bruno", 0.4)
	st := Merge(s, Input{Now: now, Trips: tripFeed(now.Add(-30*time.Second), tripUpdates162(t, 0)), Vehicles: vehicles})
	p := st.Trips["162"].Position
	if p == nil || p.Estimated != "" || p.Between != [2]string{"south-san-francisco", "san-bruno"} || !p.AsOf.Equal(fix) || p.Bearing == nil {
		t.Fatalf("162 position = %+v, want 511's fix between South San Francisco and San Bruno", p)
	}
	if f := p.Fraction; f < 0.39 || f > 0.41 {
		t.Errorf("fraction %v, want 0.4", f)
	}
	// The wire format for a fix is what it was: no "estimated" key.
	if strings.Contains(mustJSONString(t, p), "estimated") {
		t.Errorf("wire position %s", mustJSONString(t, p))
	}
}

func TestPositionAheadOfUnreachedStopIsEstimated(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:44")
	// At 8:39:15 511 had the train due at San Bruno 8:42, yet the vehicle
	// reported itself past Millbrae.
	fix := la(t, "2026-11-17 20:39").Add(15 * time.Second)
	vehicles := vehicleFeed(t, fix.Add(15*time.Second), fix, "162", "millbrae", "burlingame", 0.5)
	st := Merge(s, Input{Now: now, Trips: tripFeed(now.Add(-30*time.Second), tripUpdates162(t, 0)), Vehicles: vehicles})
	if p := st.Trips["162"].Position; p == nil || p.Estimated != EstimatedFromStopTimes || p.Between != [2]string{"san-bruno", "millbrae"} {
		t.Fatalf("162 position = %+v, want estimated from stop times", p)
	}
}

// #156: before its first stop a train is at that station, and says so: the
// same station twice in Between, fraction 0.
func TestBeforeFirstStopIsAtTheStation(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:40")
	// 511 says 162 leaves San Francisco 25 min late (made up), while the
	// vehicle reports itself at Millbrae.
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("162")}, StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{
		stu("70012", la(t, "2026-11-17 20:50")),
		stu("70022", la(t, "2026-11-17 20:55")),
	}}
	vehicles := vehicleFeed(t, now, now.Add(-time.Minute), "162", "millbrae", "burlingame", 0)
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu), Vehicles: vehicles})
	p := st.Trips["162"].Position
	if p == nil || p.Estimated != EstimatedFromStopTimes || p.Between != [2]string{"san-francisco", "san-francisco"} || p.Fraction != 0 {
		t.Fatalf("162 position = %+v, want estimated at San Francisco", p)
	}
	sf, _ := s.Station("san-francisco")
	if d := distanceM(p.Lat, p.Lon, sf.Lat, sf.Lon); d > 1 {
		t.Errorf("%.0f m from San Francisco", d)
	}
}

// #156: after its last stop a train is at the terminus, not arriving there.
func TestAtTheTerminus(t *testing.T) {
	s := loadSchedule(t)
	trains := s.TrainsByNumber("162")
	if len(trains) == 0 {
		t.Fatal("no train 162")
	}
	stops := trains[0].Stops
	last, before := stops[len(stops)-1].StationID, stops[len(stops)-2].StationID
	platform := func(id string) string { st, _ := s.Station(id); return st.Platforms["sb"] }
	now := la(t, "2026-11-17 21:45")
	// Made up: 511 has 162 reaching its last two stops at 21:30 and 21:40,
	// while a fix (21:44) puts it back near San Francisco.
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("162")}, StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{
		stu(platform(before), la(t, "2026-11-17 21:30")),
		stu(platform(last), la(t, "2026-11-17 21:40")),
	}}
	fix := la(t, "2026-11-17 21:44")
	vehicles := vehicleFeed(t, fix, fix, "162", "san-francisco", "22nd-street", 0.5)
	st := Merge(s, Input{Now: now, Trips: tripFeed(now.Add(-30*time.Second), tu), Vehicles: vehicles})
	p := st.Trips["162"].Position
	if p == nil || p.Estimated != EstimatedFromStopTimes || p.Between != [2]string{last, last} || p.Fraction != 0 {
		t.Fatalf("162 position = %+v, want estimated at %s", p, last)
	}
}

// #155: an old copy of the stop times never overrides a fresh fix.
func TestFreshFixBeatsOldStopTimes(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:44")
	fix := now.Add(-20 * time.Second)
	// The trip updates stopped at 20:40: four minutes old, stale. They say
	// 162 left San Bruno at 20:42; the fix puts it near San Francisco.
	trips := tripFeed(la(t, "2026-11-17 20:40"), tripUpdates162(t, 0))
	vehicles := vehicleFeed(t, fix, fix, "162", "san-francisco", "22nd-street", 0.5)
	st := Merge(s, Input{Now: now, Trips: trips, Vehicles: vehicles})
	p := st.Trips["162"].Position
	if p == nil || p.Estimated != "" || p.Between != [2]string{"san-francisco", "22nd-street"} || !p.AsOf.Equal(fix) {
		t.Fatalf("162 position = %+v, want 511's fix", p)
	}
	// A rejected copy is as stale as an old one.
	trips = tripFeed(now.Add(-30*time.Second), tripUpdates162(t, 0))
	trips.Rejected = true
	if p := Merge(s, Input{Now: now, Trips: trips, Vehicles: vehicles}).Trips["162"].Position; p == nil || p.Estimated != "" {
		t.Errorf("with the trip updates rejected: %+v, want the fix", p)
	}
}

func TestFixNewerThanStopTimesByOver90s(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-11-17 20:44")
	fix := now.Add(-20 * time.Second)
	trips := tripFeed(fix.Add(-100*time.Second), tripUpdates162(t, 0))
	trips.Every = 5 * time.Minute // not stale: polled every 5 min
	if trips.Stale(now) {
		t.Fatal("the trip updates are stale; the test wants them current")
	}
	vehicles := vehicleFeed(t, fix, fix, "162", "san-francisco", "22nd-street", 0.5)
	p := Merge(s, Input{Now: now, Trips: trips, Vehicles: vehicles}).Trips["162"].Position
	if p == nil || p.Estimated != "" || p.Between != [2]string{"san-francisco", "22nd-street"} {
		t.Fatalf("162 position = %+v, want 511's fix", p)
	}
}

// The recordings (testdata/README.md) never disagree: every position in every
// poll is 511's fix. 217 reports in 17 polls; see the PR for #122.
func TestRecordedPositionsAgreeWithStopUpdates(t *testing.T) {
	s := loadSchedule(t)
	n := 0
	for _, set := range []string{"recorded", "evening"} {
		for _, in := range recordedIn(t, set) {
			for _, p := range Merge(s, in).Positions {
				n++
				if p.Estimated != "" {
					t.Errorf("%s at %s: train %s estimated: %+v", set, in.Now.Format(time.RFC3339), p.Train, p)
				}
			}
		}
	}
	if n != 217 {
		t.Errorf("%d positions in the recordings, want 217", n)
	}
}

func mustJSONString(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
