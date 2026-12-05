package merge

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/schedule"
)

func loadSchedule(t *testing.T) *schedule.Schedule {
	t.Helper()
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// recorded returns the late-night recorded polls in order, each as merge feeds.
func recorded(t *testing.T) []Input { t.Helper(); return recordedIn(t, "recorded") }

// recordedIn reads the polls in testdata/<set>: "recorded" (Fri 2026-10-23,
// 22:46 PT, quiet) or "evening" (Thu 2026-10-29, 17:50 PT, the commute peak).
func recordedIn(t *testing.T, set string) []Input {
	t.Helper()
	dirs, err := filepath.Glob("../../testdata/" + set + "/*")
	if err != nil || len(dirs) == 0 {
		t.Fatalf("no recordings: %v", err)
	}
	sort.Strings(dirs)
	var out []Input
	for _, d := range dirs {
		in := Input{}
		for _, k := range feed.Kinds {
			b, err := os.ReadFile(filepath.Join(d, string(k)+".pb"))
			if err != nil {
				t.Fatal(err)
			}
			m, err := feed.Decode(b)
			if err != nil {
				t.Fatal(err)
			}
			f := &Feed{Msg: m, AsOf: time.Unix(int64(m.GetHeader().GetTimestamp()), 0)}
			switch k {
			case feed.TripUpdates:
				in.Trips = f
				in.Now = f.AsOf.Add(5 * time.Second)
			case feed.VehiclePositions:
				in.Vehicles = f
			case feed.ServiceAlerts:
				in.Alerts = f
			}
		}
		out = append(out, in)
	}
	return out
}

func la(t *testing.T, s string) time.Time {
	t.Helper()
	loc, _ := time.LoadLocation("America/Los_Angeles")
	v, err := time.ParseInLocation("2006-01-02 15:04", s, loc)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func departure(v *StationView, train string) (Departure, bool) {
	for _, d := range v.Departures {
		if d.Train == train {
			return d, true
		}
	}
	return Departure{}, false
}

func stop(v *TripView, station string) TripStop {
	for _, s := range v.Stops {
		if s.StationID == station {
			return s
		}
	}
	return TripStop{}
}

// The first recording: Friday 2026-10-23 22:46 PT, train 170 southbound
// between San Bruno and Millbrae.
func TestRecordedFrame(t *testing.T) {
	s := loadSchedule(t)
	in := recorded(t)[0]
	st := Merge(s, in)

	if st.Stale || st.Source != "511" || st.AsOf == nil || !st.AsOf.Equal(in.Trips.AsOf) {
		t.Fatalf("header = %+v", st.Header)
	}
	trip := st.Trips["170"]
	if trip.Status != "running" || trip.ServiceDate != "2026-10-23" || !trip.RunsToday {
		t.Fatalf("170: status %s date %s runsToday %v", trip.Status, trip.ServiceDate, trip.RunsToday)
	}
	if got := stop(trip, "san-bruno"); got.Status != "departed" || got.Provenance != FromLive {
		t.Errorf("170 at San Bruno: %+v", got)
	}
	mb := stop(trip, "millbrae")
	if mb.Status != "upcoming" || mb.ExpectedAt == nil || mb.DelayMinutes == nil {
		t.Fatalf("170 at Millbrae: %+v", mb)
	}
	// 511 predicts arrival 22:45:42 against a 22:46 timetable: on time.
	if *mb.DelayMinutes != 0 {
		t.Errorf("170 at Millbrae delay = %d, want 0 (arrival compared with timetable)", *mb.DelayMinutes)
	}
	if trip.Position == nil || trip.Position.Between != [2]string{"san-bruno", "millbrae"} {
		t.Fatalf("170 position = %+v", trip.Position)
	}
	if f := trip.Position.Fraction; f <= 0 || f >= 1 {
		t.Errorf("fraction %v not inside the segment", f)
	}

	sf := st.Stations["san-francisco"]
	d, ok := departure(sf, "172")
	if !ok || d.Status != "scheduled" || d.Provenance != FromLive || d.Departs != "22:55" || d.Destination != "tamien" {
		t.Errorf("SF 172 = %+v (found %v)", d, ok)
	}
	// Positions are only for trains 511 reports, and the vehicles view has them all.
	if !jsonEqual(t, st.Vehicles.Vehicles, st.Positions) || st.Vehicles.Stale || !st.Vehicles.AsOf.Equal(in.Vehicles.AsOf) {
		t.Errorf("vehicles view %s, positions %s", mustJSON(st.Vehicles), mustJSON(st.Positions))
	}
	for _, p := range st.Positions {
		if p.Service == "" || (p.Direction != "nb" && p.Direction != "sb") {
			t.Errorf("position %s without service or direction: %+v", p.Train, p)
		}
	}
	// Positions are only for trains 511 reports.
	if len(st.Positions) != len(in.Vehicles.Msg.Entity) {
		t.Errorf("%d positions for %d vehicles", len(st.Positions), len(in.Vehicles.Msg.Entity))
	}
	for _, v := range sf.Departures {
		if v.ScheduledAt.Before(in.Now.Add(-WindowBack)) || v.ScheduledAt.After(in.Now.Add(WindowAhead)) {
			if v.ExpectedAt == nil {
				t.Errorf("departure %s at %s is outside the window", v.Train, v.ScheduledAt)
			}
		}
	}
}

// The evening recording: real 511 polls at the Thursday commute peak, every
// trip known to the schedule, every vehicle placed, and a real alert.
func TestEveningRecording(t *testing.T) {
	s := loadSchedule(t)
	frames := recordedIn(t, "evening")
	if len(frames) < 10 {
		t.Fatalf("%d evening frames", len(frames))
	}
	for _, in := range frames {
		st := Merge(s, in)
		if st.Stale || st.Source != "511" {
			t.Fatalf("%s: header %+v", in.Now, st.Header)
		}
		for _, e := range in.Trips.Msg.GetEntity() {
			if id := e.GetTripUpdate().GetTrip().GetTripId(); id != "" {
				if _, ok := s.TrainByTrip(id); !ok {
					t.Errorf("%s: trip %s not in the schedule", in.Now, id)
				}
			}
		}
		if len(st.Positions) != len(in.Vehicles.Msg.Entity) || len(st.Positions) < 12 {
			t.Errorf("%s: %d positions for %d vehicles", in.Now, len(st.Positions), len(in.Vehicles.Msg.Entity))
		}
		// The one alert names San Mateo's northbound elevator as its stop.
		if len(st.Alerts) != 1 || st.Alerts[0].Affects.AgencyWide || !has(st.Alerts[0].Affects.StationIDs, "san-mateo") {
			t.Errorf("%s: alerts %s", in.Now, mustJSON(st.Alerts))
		} else if len(st.Stations["san-mateo"].Alerts) != 1 || len(st.Stations["belmont"].Alerts) != 0 {
			t.Errorf("%s: elevator alert not targeted at San Mateo only", in.Now)
		}
		live := 0
		for _, d := range st.Stations["san-francisco"].Departures {
			if d.Provenance == FromLive {
				live++
			}
		}
		if live < 5 {
			t.Errorf("%s: %d live rows at SF", in.Now, live)
		}
	}
}

func TestReplayIsIllustrative(t *testing.T) {
	s := loadSchedule(t)
	in := recorded(t)[0]
	in.Replay = true
	st := Merge(s, in)
	if st.Source != "replay" {
		t.Fatalf("source = %q", st.Source)
	}
	if got := stop(st.Trips["170"], "millbrae").Provenance; got != FromIllustrative {
		t.Errorf("replayed stop provenance = %s", got)
	}
	if st.Trips["170"].Position.Provenance != FromIllustrative {
		t.Errorf("replayed position provenance = %s", st.Trips["170"].Position.Provenance)
	}
	// Trains 511 says nothing about stay schedule.
	d, _ := departure(st.Stations["palo-alto"], "166")
	if d.Provenance != FromSchedule {
		t.Errorf("166 at Palo Alto provenance = %s, want schedule", d.Provenance)
	}
}

func TestStale(t *testing.T) {
	s := loadSchedule(t)
	base := recorded(t)[0]

	in := base
	in.Now = base.Trips.AsOf.Add(StaleAfter + time.Second)
	if !Merge(s, in).Stale {
		t.Error("feed older than 90 s is not stale")
	}

	in = base
	in.Now = base.Trips.AsOf.Add(StaleAfter - time.Second)
	if Merge(s, in).Stale {
		t.Error("feed younger than 90 s is stale")
	}

	// Per feed: a rejected vehicles feed makes the map stale, not the boards.
	in = base
	rejected := *base.Vehicles
	rejected.Rejected = true
	in.Vehicles = &rejected
	if st := Merge(s, in); st.Stale || !st.Vehicles.Stale {
		t.Errorf("vehicles rejected: boards stale %v, map stale %v", st.Stale, st.Vehicles.Stale)
	}
	in = base
	rejected = *base.Trips
	rejected.Rejected = true
	in.Trips = &rejected
	if st := Merge(s, in); !st.Stale || st.Vehicles.Stale || !st.Trips["170"].Stale {
		t.Errorf("trip updates rejected: boards stale %v, map stale %v", st.Stale, st.Vehicles.Stale)
	}

	in = Input{Now: base.Now}
	st := Merge(s, in)
	if !st.Stale || st.AsOf != nil || !st.Vehicles.Stale {
		t.Errorf("no feeds yet: header %+v", st.Header)
	}
	if d := st.Stations["san-francisco"].Departures; len(d) == 0 || d[0].Provenance != FromSchedule {
		t.Errorf("no feeds yet: departures should come from the schedule: %+v", d)
	}
}

// A feed polled every 90 s is up to 90 s old just before its next poll, and
// isn't stale until that poll is 90 s overdue.
func TestStaleFollowsPollInterval(t *testing.T) {
	s := loadSchedule(t)
	in := recorded(t)[0]
	trips := *in.Trips
	trips.Every = 90 * time.Second
	in.Trips = &trips
	for _, c := range []struct {
		age   time.Duration
		stale bool
	}{
		{89 * time.Second, false},               // the next poll is due in a second
		{90*time.Second + StaleAfter, false},    // the poll is 90 s overdue: the edge
		{90*time.Second + StaleAfter + 1, true}, // past it
		{5 * time.Minute, true},                 // two polls missed
	} {
		in.Now = trips.AsOf.Add(c.age)
		if got := Merge(s, in).Stale; got != c.stale {
			t.Errorf("trip updates %s old, polled every 90 s: stale %v, want %v", c.age, got, c.stale)
		}
	}
	// Vehicle positions every 5 min: 4 minutes old is current.
	vp := *in.Vehicles
	vp.Every = 5 * time.Minute
	in.Vehicles = &vp
	in.Now = vp.AsOf.Add(4 * time.Minute)
	if Merge(s, in).Vehicles.Stale {
		t.Error("vehicle positions 4 min old, polled every 5 min, are stale")
	}
}

// tripFeed builds a TripUpdates feed in code. Every delay in these tests is
// invented for the test.
func tripFeed(at time.Time, updates ...*gtfs.TripUpdate) *Feed {
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(at.Unix()))}}
	for _, u := range updates {
		m.Entity = append(m.Entity, &gtfs.FeedEntity{Id: proto.String(u.GetTrip().GetTripId()), TripUpdate: u})
	}
	return &Feed{Msg: m, AsOf: at}
}

func stu(stopID string, at time.Time) *gtfs.TripUpdate_StopTimeUpdate {
	return &gtfs.TripUpdate_StopTimeUpdate{StopId: proto.String(stopID),
		Arrival: &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(at.Unix())}}
}

// The design scenario (docs/data.md): Thursday 2026-10-22, 5:57 PM, from San
// Francisco. 526 leaves 6:20 on time; 154 at 6:25 runs +4 min. The schedule
// times are the real published ones; the +4 is the scenario's illustrative
// delay, fed in here as if 511 had reported it.
func TestScenarioDelay(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 17:57")
	tu := &gtfs.TripUpdate{
		Trip: &gtfs.TripDescriptor{TripId: proto.String("154")},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{
			stu("70012", la(t, "2026-10-22 18:29")), // San Francisco southbound platform
			stu("70022", la(t, "2026-10-22 18:34")), // 22nd Street
		},
	}
	st := Merge(s, Input{Now: now, Trips: tripFeed(now.Add(-10*time.Second), tu)})
	sf := st.Stations["san-francisco"]

	var next []string
	for _, d := range sf.Departures {
		if d.Direction == "sb" && d.Status == "scheduled" {
			next = append(next, d.Train)
		}
	}
	if len(next) < 3 || next[0] != "526" || next[1] != "154" || next[2] != "428" {
		t.Fatalf("next southbound from SF = %v, want 526, 154, 428 first", next)
	}
	d526, _ := departure(sf, "526")
	if d526.Departs != "18:20" || d526.Provenance != FromSchedule || d526.DelayMinutes != nil {
		t.Errorf("526 = %+v", d526)
	}
	d154, _ := departure(sf, "154")
	if d154.DelayMinutes == nil || *d154.DelayMinutes != 4 || d154.Provenance != FromLive || d154.Departs != "18:25" {
		t.Errorf("154 = %+v", d154)
	}
	// The delay carries forward to stops 511 did not mention.
	pa := stop(st.Trips["154"], "palo-alto")
	if pa.DelayMinutes == nil || *pa.DelayMinutes != 4 {
		t.Errorf("154 at Palo Alto delay = %v, want the +4 carried from 22nd Street", pa.DelayMinutes)
	}
	// "around 7:18 with today's delay" (docs/screens.md)
	if pa.ExpectedAt == nil || pa.ExpectedAt.Format("15:04") != "19:18" {
		t.Errorf("154 at Palo Alto expected %v", pa.ExpectedAt)
	}
	// Departed trains from the scenario are in the window, by schedule.
	if d, ok := departure(sf, "152"); !ok || d.Status != "departed" {
		t.Errorf("152 = %+v (found %v)", d, ok)
	}
}

// The design scenario at San Jose Diridon (docs/data.md): northbound at 5:57
// PM on Thursday 2026-10-22 the next trains are 153, 527 and 155, at the
// published 17:58, 18:22 and 18:28. packages/data asserts the same rows
// (test/live.test.ts). Schedule only: tracks and boarding are the fixture's
// illustrative layer, not the service's.
func TestScenarioDiridonNorthbound(t *testing.T) {
	s := loadSchedule(t)
	st := Merge(s, Input{Now: la(t, "2026-10-22 17:57")})
	var next []string
	for _, d := range st.Stations["san-jose-diridon"].Departures {
		if d.Direction == "nb" && d.Status != "departed" {
			next = append(next, d.Train+" "+d.Departs)
			if d.Provenance != FromSchedule {
				t.Errorf("%s provenance %s", d.Train, d.Provenance)
			}
		}
	}
	want := []string{"153 17:58", "527 18:22", "155 18:28"}
	if len(next) < 3 || next[0] != want[0] || next[1] != want[1] || next[2] != want[2] {
		t.Fatalf("next northbound from Diridon = %v, want %v first", next, want)
	}
}

// On the day after Thanksgiving the 101 that runs is the holiday trip M101;
// the trip page for "101" shows that run, today.
func TestHolidayTwinTrip(t *testing.T) {
	s := loadSchedule(t)
	st := Merge(s, Input{Now: la(t, "2026-11-27 03:00")})
	v := st.Trips["101"]
	if !v.RunsToday || v.ServiceDate != "2026-11-27" {
		t.Errorf("101 on 2026-11-27: runsToday %v date %s", v.RunsToday, v.ServiceDate)
	}
}

func TestCancelledAndSkipped(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 17:57")
	cancelled := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("526"),
		ScheduleRelationship: gtfs.TripDescriptor_CANCELED.Enum()}}
	skip := stu("70172", la(t, "2026-10-22 19:14")) // 154 skips Palo Alto
	skip.ScheduleRelationship = gtfs.TripUpdate_StopTimeUpdate_SKIPPED.Enum()
	skipped := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("154")},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{stu("70012", la(t, "2026-10-22 18:25")), skip}}

	st := Merge(s, Input{Now: now, Trips: tripFeed(now, cancelled, skipped)})
	if d, _ := departure(st.Stations["san-francisco"], "526"); d.Status != "cancelled" {
		t.Errorf("526 from SF = %s", d.Status)
	}
	if st.Trips["526"].Status != "cancelled" {
		t.Errorf("trip 526 = %s", st.Trips["526"].Status)
	}
	if d, _ := departure(st.Stations["palo-alto"], "154"); d.Status != "cancelled" {
		t.Errorf("154 at Palo Alto = %s, want cancelled (skipped stop)", d.Status)
	}
	if got := stop(st.Trips["154"], "palo-alto").Status; got != "skipped" {
		t.Errorf("154 stop at Palo Alto = %s", got)
	}
	if d, _ := departure(st.Stations["san-francisco"], "154"); d.Status != "scheduled" {
		t.Errorf("154 from SF = %s", d.Status)
	}
}

func TestBoarding(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 18:19")
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("526")},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{stu("70012", la(t, "2026-10-22 18:20"))}}
	sf, _ := s.Station("san-francisco")
	vp := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(now.Unix()))},
		Entity: []*gtfs.FeedEntity{{Id: proto.String("526"), Vehicle: &gtfs.VehiclePosition{
			Trip:     &gtfs.TripDescriptor{TripId: proto.String("526")},
			Position: &gtfs.Position{Latitude: proto.Float32(float32(sf.Lat)), Longitude: proto.Float32(float32(sf.Lon))},
		}}}}
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu), Vehicles: &Feed{Msg: vp, AsOf: now}})
	if d, _ := departure(st.Stations["san-francisco"], "526"); d.Status != "boarding" {
		t.Errorf("526 at SF with the train on the platform = %s", d.Status)
	}
	if p := st.Trips["526"].Position; p == nil || p.Between != [2]string{"san-francisco", "22nd-street"} || p.Fraction != 0 {
		t.Errorf("526 position = %+v", p)
	}
}

func TestTripNotRunningToday(t *testing.T) {
	s := loadSchedule(t)
	// 526 is a weekday train; on Saturday the trip view shows Monday's run.
	st := Merge(s, Input{Now: la(t, "2026-10-24 12:00")})
	v := st.Trips["526"]
	if v.RunsToday || v.ServiceDate != "2026-10-26" || v.Status != "scheduled" {
		t.Errorf("526 on Saturday: runsToday %v date %s status %s", v.RunsToday, v.ServiceDate, v.Status)
	}
	if len(st.Stations["san-francisco"].Departures) == 0 {
		t.Error("no weekend departures from SF")
	}
	for _, d := range st.Stations["san-francisco"].Departures {
		if d.Service != "weekend" && d.Service != "south-county" {
			// South County never reaches SF; anything else would be a weekday train on a Saturday.
			t.Errorf("weekday train %s (%s) listed on a Saturday", d.Train, d.Service)
		}
	}
}

func alertFeed(at time.Time, alerts map[string]*gtfs.Alert) *Feed {
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(at.Unix()))}}
	ids := make([]string, 0, len(alerts))
	for id := range alerts {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		m.Entity = append(m.Entity, &gtfs.FeedEntity{Id: proto.String(id), Alert: alerts[id]})
	}
	return &Feed{Msg: m, AsOf: at}
}

func text(s string) *gtfs.TranslatedString {
	return &gtfs.TranslatedString{Translation: []*gtfs.TranslatedString_Translation{{Text: proto.String(s), Language: proto.String("en")}}}
}

func period(start, end time.Time) *gtfs.TimeRange {
	r := &gtfs.TimeRange{}
	if !start.IsZero() {
		r.Start = proto.Uint64(uint64(start.Unix()))
	}
	if !end.IsZero() {
		r.End = proto.Uint64(uint64(end.Unix()))
	}
	return r
}

// Alert text here is made up for the test; targeting is what is checked.
func TestAlerts(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 17:57")
	f := alertFeed(now, map[string]*gtfs.Alert{
		"delay-154": {
			HeaderText:     text("Train 154 delayed"),
			Effect:         gtfs.Alert_SIGNIFICANT_DELAYS.Enum(),
			SeverityLevel:  gtfs.Alert_WARNING.Enum(),
			InformedEntity: []*gtfs.EntitySelector{{Trip: &gtfs.TripDescriptor{TripId: proto.String("154")}}},
		},
		"diridon": {
			HeaderText:     text("Construction at San Jose Diridon"),
			ActivePeriod:   []*gtfs.TimeRange{period(la(t, "2026-10-01 00:00"), la(t, "2026-12-31 23:59"))},
			InformedEntity: []*gtfs.EntitySelector{{StopId: proto.String("70261")}},
		},
		"later": {
			HeaderText:     text("Planned change"),
			ActivePeriod:   []*gtfs.TimeRange{period(la(t, "2027-01-01 00:00"), time.Time{})},
			InformedEntity: []*gtfs.EntitySelector{{AgencyId: proto.String("CT")}},
		},
		"over": {
			HeaderText:     text("Yesterday's problem"),
			ActivePeriod:   []*gtfs.TimeRange{period(la(t, "2026-10-21 08:00"), la(t, "2026-10-21 09:00"))},
			InformedEntity: []*gtfs.EntitySelector{{RouteId: proto.String("Express")}},
		},
	})
	st := Merge(s, Input{Now: now, Alerts: f})

	byID := map[string]Alert{}
	for _, a := range st.Alerts {
		byID[a.ID] = a
	}
	if _, ok := byID["over"]; ok {
		t.Error("ended alert kept")
	}
	if a := byID["delay-154"]; a.Severity != "minor" || a.Effect != "significant-delays" || len(a.Affects.TrainNumbers) != 1 || a.Affects.TrainNumbers[0] != "154" {
		t.Errorf("delay-154 = %+v", a)
	}
	if a := byID["diridon"]; a.Severity != "info" || len(a.Affects.StationIDs) != 1 || a.Affects.StationIDs[0] != "san-jose-diridon" || a.EndsAt == nil {
		t.Errorf("diridon = %+v", a)
	}
	if a := byID["later"]; a.Severity != "planned" || !a.Affects.AgencyWide {
		t.Errorf("later = %+v", a)
	}

	ids := func(as []Alert) map[string]bool {
		m := map[string]bool{}
		for _, a := range as {
			m[a.ID] = true
		}
		return m
	}
	sf := ids(st.Stations["san-francisco"].Alerts)
	if !sf["delay-154"] || sf["diridon"] || !sf["later"] {
		t.Errorf("SF alerts = %v: want the 154 delay (154 departs SF) and the agency-wide one, not Diridon", sf)
	}
	if t526 := ids(st.Trips["526"].Alerts); !t526["diridon"] || t526["delay-154"] {
		t.Errorf("526 alerts = %v: 526 ends at Diridon; 154's delay is not its", t526)
	}
}

// Applying each patch to the previous snapshot must give the next snapshot,
// across every recorded poll and a refresh between them.
func TestPatchesReproduceSnapshots(t *testing.T) {
	for _, set := range []string{"recorded", "evening"} {
		t.Run(set, func(t *testing.T) { patchesReproduceSnapshots(t, recordedIn(t, set)) })
	}
}

func patchesReproduceSnapshots(t *testing.T, frames []Input) {
	s := loadSchedule(t)
	var inputs []Input
	for _, f := range frames {
		inputs = append(inputs, f)
		later := f
		later.Now = f.Now.Add(40 * time.Second)
		inputs = append(inputs, later)
	}
	var prev *State
	patches, freshness, vehiclePatches := 0, 0, 0
	for _, in := range inputs {
		next := Merge(s, in)
		for id, v := range next.Stations {
			var old *StationView
			if prev != nil {
				old = prev.Stations[id]
			}
			ev, ok := DiffStation(old, v)
			if !ok {
				if !jsonEqual(t, old, v) {
					t.Fatalf("station %s changed but no event", id)
				}
				continue
			}
			got := applyStation(t, old, ev)
			if !jsonEqual(t, got, v) {
				t.Fatalf("station %s: patch did not reproduce snapshot\n got %s\nwant %s", id, mustJSON(got), mustJSON(v))
			}
			switch ev.Type {
			case EventPatch:
				patches++
			case EventFreshness:
				freshness++
			}
		}
		for n, v := range next.Trips {
			var old *TripView
			if prev != nil {
				old = prev.Trips[n]
			}
			ev, ok := DiffTrip(old, v)
			if !ok {
				continue
			}
			got := applyTrip(t, old, ev)
			if !jsonEqual(t, got, v) {
				t.Fatalf("trip %s: patch did not reproduce snapshot\n got %s\nwant %s", n, mustJSON(got), mustJSON(v))
			}
		}
		var oldVehicles *VehiclesView
		if prev != nil {
			oldVehicles = prev.Vehicles
		}
		if ev, ok := DiffVehicles(oldVehicles, next.Vehicles); ok {
			if ev.Type == EventPatch {
				vehiclePatches++
			}
			got := applyVehicles(t, oldVehicles, ev)
			if !jsonEqual(t, got, next.Vehicles) {
				t.Fatalf("vehicles: patch did not reproduce snapshot\n got %s\nwant %s", mustJSON(got), mustJSON(next.Vehicles))
			}
		} else if !jsonEqual(t, oldVehicles, next.Vehicles) {
			t.Fatal("vehicles changed but no event")
		}
		var oldLine *AlertsView
		if prev != nil {
			oldLine = prev.Line
		}
		if ev, ok := DiffAlerts(oldLine, next.Line); ok {
			if got := applyAlerts(t, oldLine, ev); !jsonEqual(t, got, next.Line) {
				t.Fatalf("alerts: patch did not reproduce snapshot\n got %s\nwant %s", mustJSON(got), mustJSON(next.Line))
			}
		} else if !jsonEqual(t, oldLine, next.Line) {
			t.Fatal("line alerts changed but no event")
		}
		prev = next
	}
	if patches == 0 || freshness == 0 || vehiclePatches == 0 {
		t.Errorf("expected station patches, freshness-only events and vehicle patches, got %d, %d and %d", patches, freshness, vehiclePatches)
	}
}

func TestNoEventWhenNothingChanged(t *testing.T) {
	s := loadSchedule(t)
	in := recorded(t)[0]
	a, b := Merge(s, in), Merge(s, in)
	if _, ok := DiffStation(a.Stations["palo-alto"], b.Stations["palo-alto"]); ok {
		t.Error("identical station views produced an event")
	}
	if _, ok := DiffTrip(a.Trips["170"], b.Trips["170"]); ok {
		t.Error("identical trip views produced an event")
	}
}

func jsonEqual(t *testing.T, a, b any) bool {
	t.Helper()
	return string(mustJSON(a)) == string(mustJSON(b))
}

func roundTrip[T any](t *testing.T, v any) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(mustJSON(v), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// applyStation is what a client does with an event.
func applyStation(t *testing.T, old *StationView, ev Event) *StationView {
	switch ev.Type {
	case EventSnapshot:
		v := roundTrip[StationView](t, ev.Data)
		return &v
	case EventFreshness:
		v := roundTrip[StationView](t, old)
		f := roundTrip[ViewFreshness](t, ev.Data)
		v.Header, v.AlertsFreshness = f.Header, f.AlertsFreshness
		return &v
	}
	p := roundTrip[StationPatch](t, ev.Data)
	v := roundTrip[StationView](t, old)
	v.Header, v.AlertsFreshness = p.Header, p.AlertsFreshness
	if p.Departures != nil {
		v.Departures = applyChanges(v.Departures, p.Departures, func(d Departure) string { return d.Train })
		sort.SliceStable(v.Departures, func(i, j int) bool {
			a, b := v.Departures[i], v.Departures[j]
			if !a.ScheduledAt.Equal(b.ScheduledAt) {
				return a.ScheduledAt.Before(b.ScheduledAt)
			}
			return trainLess(a.Train, b.Train)
		})
	}
	if p.Alerts != nil {
		v.Alerts = applyChanges(v.Alerts, p.Alerts, func(a Alert) string { return a.ID })
		sort.Slice(v.Alerts, func(i, j int) bool { return v.Alerts[i].ID < v.Alerts[j].ID })
	}
	return &v
}

// applyVehicles is the client algorithm for /sse/vehicles: upsert and remove
// by train, keep the list in train order.
func applyVehicles(t *testing.T, old *VehiclesView, ev Event) *VehiclesView {
	switch ev.Type {
	case EventSnapshot:
		v := roundTrip[VehiclesView](t, ev.Data)
		return &v
	case EventFreshness:
		v := roundTrip[VehiclesView](t, old)
		v.Header = roundTrip[Header](t, ev.Data)
		return &v
	}
	p := roundTrip[VehiclesPatch](t, ev.Data)
	v := roundTrip[VehiclesView](t, old)
	v.Header = p.Header
	if p.Vehicles != nil {
		v.Vehicles = applyChanges(v.Vehicles, p.Vehicles, func(x VehiclePosition) string { return x.Train })
		sort.Slice(v.Vehicles, func(i, j int) bool { return trainLess(v.Vehicles[i].Train, v.Vehicles[j].Train) })
	}
	return &v
}

func applyTrip(t *testing.T, old *TripView, ev Event) *TripView {
	switch ev.Type {
	case EventSnapshot:
		v := roundTrip[TripView](t, ev.Data)
		return &v
	case EventFreshness:
		v := roundTrip[TripView](t, old)
		f := roundTrip[ViewFreshness](t, ev.Data)
		v.Header, v.AlertsFreshness = f.Header, f.AlertsFreshness
		return &v
	}
	p := roundTrip[TripPatch](t, ev.Data)
	v := roundTrip[TripView](t, old)
	v.Header, v.AlertsFreshness = p.Header, p.AlertsFreshness
	if p.Status != "" {
		v.Status = p.Status
	}
	if p.Stops != nil {
		// Stops keep their order; patches replace in place.
		for _, u := range p.Stops.Upsert {
			for i := range v.Stops {
				if v.Stops[i].StationID == u.StationID {
					v.Stops[i] = u
				}
			}
		}
	}
	if p.Position != nil {
		v.Position = nil
		if string(p.Position) != "null" {
			if err := json.Unmarshal(p.Position, &v.Position); err != nil {
				t.Fatal(err)
			}
		}
	}
	if p.Alerts != nil {
		v.Alerts = applyChanges(v.Alerts, p.Alerts, func(a Alert) string { return a.ID })
		sort.Slice(v.Alerts, func(i, j int) bool { return v.Alerts[i].ID < v.Alerts[j].ID })
	}
	return &v
}

func applyChanges[T any](items []T, c *Changes[T], key func(T) string) []T {
	gone := map[string]bool{}
	for _, k := range c.Remove {
		gone[k] = true
	}
	up := map[string]T{}
	for _, u := range c.Upsert {
		up[key(u)] = u
	}
	out := []T{}
	for _, x := range items {
		k := key(x)
		if gone[k] {
			continue
		}
		if u, ok := up[k]; ok {
			x = u
			delete(up, k)
		}
		out = append(out, x)
	}
	for _, u := range c.Upsert {
		if _, ok := up[key(u)]; ok {
			out = append(out, u)
		}
	}
	return out
}

// A train far behind schedule keeps its realtime past the scheduled end of
// its run. The 90 minutes are invented for the test.
func TestVeryLateTrain(t *testing.T) {
	s := loadSchedule(t)
	tr, _ := s.TrainByNumber("154")
	n := len(tr.Stops)
	day := la(t, "2026-10-22 00:00")
	var updates []*gtfs.TripUpdate_StopTimeUpdate
	for i := n - 3; i < n; i++ {
		arr, _ := s.StopTimes(tr, i, day)
		st, _ := s.Station(tr.Stops[i].StationID)
		updates = append(updates, stu(st.Platforms["sb"], arr.Add(90*time.Minute))) // southbound platform
	}
	lastArr, _ := s.StopTimes(tr, n-1, day)
	now := lastArr.Add(61 * time.Minute)
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, &gtfs.TripUpdate{
		Trip: &gtfs.TripDescriptor{TripId: proto.String("154")}, StopTimeUpdate: updates})})

	v := st.Trips["154"]
	if v.Status != "running" {
		t.Errorf("trip status %s, want running", v.Status)
	}
	last := v.Stops[n-1]
	if last.Status != "upcoming" || last.Provenance != FromLive || last.DelayMinutes == nil || *last.DelayMinutes != 90 {
		t.Errorf("terminus = %+v", last)
	}
	penultimate := tr.Stops[n-2].StationID
	if d, ok := departure(st.Stations[penultimate], "154"); !ok || d.Status != "scheduled" || d.Provenance != FromLive {
		t.Errorf("154 at %s = %+v (found %v), want on the board, live", penultimate, d, ok)
	}
}

// A cancellation published hours ahead shows on the board straight away.
func TestEarlyCancellation(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-20 16:00") // Tuesday; 154 leaves SF at 18:25
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{
		TripId: proto.String("154"), ScheduleRelationship: gtfs.TripDescriptor_CANCELED.Enum()}})})
	if d, _ := departure(st.Stations["san-francisco"], "154"); d.Status != "cancelled" || d.Provenance != FromLive {
		t.Errorf("154 from SF = %+v", d)
	}
	v := st.Trips["154"]
	if v.Status != "cancelled" {
		t.Errorf("trip status %s", v.Status)
	}
	for _, s := range v.Stops {
		if s.Status != "cancelled" {
			t.Errorf("stop %s of a cancelled trip is %s", s.StationID, s.Status)
		}
	}
	// The same update on the next day's run is not applied to today's.
	if d, _ := departure(st.Stations["san-francisco"], "526"); d.Status == "cancelled" {
		t.Error("526 cancelled by 154's update")
	}
}

// stuAD is a stop update with both of 511's events, as 511 sends them.
func stuAD(stopID string, arr, dep time.Time) *gtfs.TripUpdate_StopTimeUpdate {
	return &gtfs.TripUpdate_StopTimeUpdate{StopId: proto.String(stopID),
		Arrival:   &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(arr.Unix())},
		Departure: &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(dep.Unix())}}
}

// 154 southbound reaches Palo Alto at 19:14 by the timetable (no dwell).
func paloAlto154(t *testing.T, u ...*gtfs.TripUpdate_StopTimeUpdate) Departure {
	t.Helper()
	s := loadSchedule(t)
	now := la(t, "2026-10-22 19:13")
	var tf *Feed
	if len(u) > 0 {
		tf = tripFeed(now, &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("154")}, StopTimeUpdate: u})
	}
	st := Merge(s, Input{Now: now, Trips: tf})
	d, ok := departure(st.Stations["palo-alto"], "154")
	if !ok {
		t.Fatal("154 not in Palo Alto's departures")
	}
	return d
}

func TestDepartureCarries511sArrival(t *testing.T) {
	arr := la(t, "2026-10-22 19:14").Add(10 * time.Second)
	dep := la(t, "2026-10-22 19:15")
	d := paloAlto154(t, stuAD("70172", arr, dep))
	if d.ArrivesAt == nil || !d.ArrivesAt.Equal(arr) {
		t.Errorf("ArrivesAt = %v, want %v", d.ArrivesAt, arr)
	}
	if d.LeavesAt == nil || !d.LeavesAt.Equal(dep) {
		t.Errorf("LeavesAt = %v, want %v", d.LeavesAt, dep)
	}
	// expectedAt keeps its meaning: at a stop with no published dwell it is
	// 511's arrival, which is what the delay is measured against.
	if d.ExpectedAt == nil || !d.ExpectedAt.Equal(arr) || d.DelayMinutes == nil || *d.DelayMinutes != 0 {
		t.Errorf("ExpectedAt = %v delay %v, unchanged from before", d.ExpectedAt, d.DelayMinutes)
	}
}

func TestNoArrivalEventNoArrivesAt(t *testing.T) {
	dep := la(t, "2026-10-22 19:15")
	d := paloAlto154(t, &gtfs.TripUpdate_StopTimeUpdate{StopId: proto.String("70172"),
		Departure: &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(dep.Unix())}})
	if d.ArrivesAt != nil {
		t.Errorf("ArrivesAt = %v, want nil", d.ArrivesAt)
	}
	if d.LeavesAt == nil || !d.LeavesAt.Equal(dep) {
		t.Errorf("LeavesAt = %v, want %v", d.LeavesAt, dep)
	}
}

func TestScheduleOnlyHasNoArrivesAt(t *testing.T) {
	d := paloAlto154(t)
	if d.ArrivesAt != nil || d.LeavesAt != nil || d.Provenance != FromSchedule {
		t.Errorf("schedule-only 154 = %+v", d)
	}
}

// A delay carried from an earlier stop is not 511's event at this one.
func TestCarriedDelayHasNoArrivesAt(t *testing.T) {
	d := paloAlto154(t, stuAD("70012", la(t, "2026-10-22 18:29"), la(t, "2026-10-22 18:30")))
	if d.Provenance == FromSchedule || d.ArrivesAt != nil || d.LeavesAt != nil {
		t.Errorf("carried 154 = %+v", d)
	}
}

func TestFirstStopHasNoArrivesAt(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 18:20")
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("154")},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{stuAD("70012", la(t, "2026-10-22 18:24"), la(t, "2026-10-22 18:25"))}}
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu)})
	d, _ := departure(st.Stations["san-francisco"], "154")
	if d.ArrivesAt != nil || d.LeavesAt == nil {
		t.Errorf("154 from SF = arrives %v leaves %v, want no arrival and 511's departure", d.ArrivesAt, d.LeavesAt)
	}
}

// A train 511 reports at the platform stays boarding past its expected time
// while 511 still predicts the stop: it hasn't left.
func TestHeldAtPlatformStaysBoarding(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 18:25") // 5 minutes past 526's expected 18:20 at SF
	tu := &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{TripId: proto.String("526")},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{stu("70012", la(t, "2026-10-22 18:20"))}}
	sf, _ := s.Station("san-francisco")
	vp := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: proto.String("2.0"), Timestamp: proto.Uint64(uint64(now.Unix()))},
		Entity: []*gtfs.FeedEntity{{Id: proto.String("526"), Vehicle: &gtfs.VehiclePosition{
			Trip:     &gtfs.TripDescriptor{TripId: proto.String("526")},
			Position: &gtfs.Position{Latitude: proto.Float32(float32(sf.Lat)), Longitude: proto.Float32(float32(sf.Lon))},
		}}}}
	st := Merge(s, Input{Now: now, Trips: tripFeed(now, tu), Vehicles: &Feed{Msg: vp, AsOf: now}})
	if d, _ := departure(st.Stations["san-francisco"], "526"); d.Status != "boarding" {
		t.Errorf("526 held at SF 5 min past its time = %s, want boarding", d.Status)
	}
	// Without the position it has departed, as before.
	st = Merge(s, Input{Now: now, Trips: tripFeed(now, tu)})
	if d, _ := departure(st.Stations["san-francisco"], "526"); d.Status != "departed" {
		t.Errorf("526 without a position = %s, want departed", d.Status)
	}
}

// At a stop with no published dwell the arrival is the event measured; when it
// is delay-only, 511's departure time is still carried.
func TestDelayOnlyArrivalKeepsLeavesAt(t *testing.T) {
	dep := la(t, "2026-10-22 19:15")
	d := paloAlto154(t, &gtfs.TripUpdate_StopTimeUpdate{StopId: proto.String("70172"),
		Arrival:   &gtfs.TripUpdate_StopTimeEvent{Delay: proto.Int32(30)},
		Departure: &gtfs.TripUpdate_StopTimeEvent{Time: proto.Int64(dep.Unix())}})
	if d.LeavesAt == nil || !d.LeavesAt.Equal(dep) || d.ArrivesAt != nil {
		t.Errorf("154 with a delay-only arrival = arrives %v leaves %v", d.ArrivesAt, d.LeavesAt)
	}
}

func TestSkippedStopHasNoArrivesAt(t *testing.T) {
	u := stuAD("70172", la(t, "2026-10-22 19:14"), la(t, "2026-10-22 19:15"))
	u.ScheduleRelationship = gtfs.TripUpdate_StopTimeUpdate_SKIPPED.Enum()
	d := paloAlto154(t, u)
	if d.ArrivesAt != nil || d.LeavesAt != nil || d.Status != "cancelled" {
		t.Errorf("skipped 154 = %+v", d)
	}
}
