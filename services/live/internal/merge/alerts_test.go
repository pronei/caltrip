package merge

import (
	"encoding/json"
	"sort"
	"strings"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

// The line's alerts are every current and planned alert, whatever station or
// train it names. Alert text here is made up for the test; what is checked is
// that nothing is filtered out.
func TestLineAlertsAreUnfiltered(t *testing.T) {
	s := loadSchedule(t)
	now := la(t, "2026-10-22 17:57")
	f := alertFeed(now, map[string]*gtfs.Alert{
		"delay-154": {
			HeaderText:     text("Train 154 delayed"),
			SeverityLevel:  gtfs.Alert_WARNING.Enum(),
			InformedEntity: []*gtfs.EntitySelector{{Trip: &gtfs.TripDescriptor{TripId: proto.String("154")}}},
		},
		"diridon": {
			HeaderText:     text("Construction at San Jose Diridon"),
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
	var got []string
	for _, a := range st.Line.Alerts {
		got = append(got, a.ID)
	}
	if strings.Join(got, ",") != "delay-154,diridon,later" {
		t.Errorf("line alerts = %v, want every current and planned one, ended dropped, by id", got)
	}
	// The SF station stream leaves Diridon out; the line keeps it.
	for _, a := range st.Stations["san-francisco"].Alerts {
		if a.ID == "diridon" {
			t.Error("SF station view has Diridon's alert")
		}
	}
	if !jsonEqual(t, st.Line.Alerts, st.Alerts) {
		t.Error("line alerts differ from the merged alerts")
	}
}

// The line's header follows the service-alerts feed: polled every 10 min, it
// is current until 90 s past its next poll, whatever trip updates are doing.
func TestLineAlertsFollowTheirOwnFeed(t *testing.T) {
	s := loadSchedule(t)
	asOf := la(t, "2026-10-22 17:50")
	f := alertFeed(asOf, nil)
	f.Every = 10 * time.Minute

	// No trip updates at all: boards are stale, the line's alerts are not.
	st := Merge(s, Input{Now: asOf.Add(10 * time.Minute), Alerts: f})
	if !st.Stations["palo-alto"].Stale {
		t.Error("a board with no trip updates is not stale")
	}
	if st.Line.Stale || st.Line.AsOf == nil || !st.Line.AsOf.Equal(asOf) {
		t.Errorf("10 min after a 10-min feed: line header %+v", st.Line.Header)
	}
	if st.Line.Alerts == nil || string(mustJSON(st.Line)) != `{"asOf":"`+asOf.Format(time.RFC3339)+`","stale":false,"source":"511","alerts":[]}` {
		t.Errorf("empty feed = %s, want alerts: []", mustJSON(st.Line))
	}
	if st := Merge(s, Input{Now: asOf.Add(10*time.Minute + StaleAfter + time.Second), Alerts: f}); !st.Line.Stale {
		t.Error("a poll 91 s overdue: line not stale")
	}
	rejected := *f
	rejected.Rejected = true
	if st := Merge(s, Input{Now: asOf.Add(time.Minute), Alerts: &rejected}); !st.Line.Stale {
		t.Error("last poll rejected: line not stale")
	}
	// Before the feed's first poll: stale, no asOf, no alerts.
	if st := Merge(s, Input{Now: asOf}); !st.Line.Stale || st.Line.AsOf != nil || len(st.Line.Alerts) != 0 {
		t.Errorf("no feed yet: %s", mustJSON(st.Line))
	}
}

// The evening recording's one alert names San Mateo's northbound elevator.
// The line view carries it with the elevator, so a client can say which.
func TestLineAlertsFromTheEveningRecording(t *testing.T) {
	s := loadSchedule(t)
	for _, in := range recordedIn(t, "evening") {
		st := Merge(s, in)
		if len(st.Line.Alerts) != 1 {
			t.Fatalf("%s: line alerts %s", in.Now, mustJSON(st.Line.Alerts))
		}
		a := st.Line.Alerts[0]
		if len(a.Affects.Elevators) != 1 || a.Affects.Elevators[0] != (AffectedElevator{ID: "SMT-01-NB", StationID: "san-mateo", Name: "San Mateo Northbound"}) {
			t.Errorf("%s: elevators %+v", in.Now, a.Affects.Elevators)
		}
		if st.Line.Stale || st.Line.AsOf == nil || !st.Line.AsOf.Equal(in.Alerts.AsOf) {
			t.Errorf("%s: line header %+v (alerts feed %s)", in.Now, st.Line.Header, in.Alerts.AsOf)
		}
	}
	// The quiet late-night recording has none: an empty list, not null.
	for _, in := range recorded(t) {
		if st := Merge(s, in); st.Line.Alerts == nil || len(st.Line.Alerts) != 0 {
			t.Errorf("%s: line alerts %s", in.Now, mustJSON(st.Line.Alerts))
		}
	}
}

// An alert that appears, changes and goes is a patch each time, and applying
// the patches gives the next snapshot. Alert text is made up for the test.
func TestLineAlertPatches(t *testing.T) {
	s := loadSchedule(t)
	at := la(t, "2026-10-22 17:50")
	elevator := &gtfs.Alert{HeaderText: text("Elevator out of service"), InformedEntity: []*gtfs.EntitySelector{{StopId: proto.String("SMT-01-NB")}}}
	changed := proto.Clone(elevator).(*gtfs.Alert)
	changed.DescriptionText = text("Use the southbound elevator and the crossing.")
	feeds := []*Feed{
		alertFeed(at, nil),
		alertFeed(at.Add(10*time.Minute), map[string]*gtfs.Alert{"smt": elevator}),
		alertFeed(at.Add(20*time.Minute), map[string]*gtfs.Alert{"smt": changed}),
		alertFeed(at.Add(30*time.Minute), nil),
	}
	var prev *AlertsView
	var types []string
	for i, f := range feeds {
		f.Every = 10 * time.Minute
		st := Merge(s, Input{Now: f.AsOf.Add(time.Minute), Alerts: f})
		ev, ok := DiffAlerts(prev, st.Line)
		if !ok {
			t.Fatalf("poll %d: no event", i)
		}
		types = append(types, ev.Type)
		if got := applyAlerts(t, prev, ev); !jsonEqual(t, got, st.Line) {
			t.Fatalf("poll %d: patch did not reproduce snapshot\n got %s\nwant %s", i, mustJSON(got), mustJSON(st.Line))
		}
		prev = st.Line
	}
	if strings.Join(types, ",") != "snapshot,patch,patch,patch" {
		t.Errorf("events = %v", types)
	}
	// Nothing new and still fresh: no event. Later, only the header changes.
	f := feeds[3]
	same := Merge(s, Input{Now: f.AsOf.Add(2 * time.Minute), Alerts: f})
	if _, ok := DiffAlerts(prev, same.Line); ok {
		t.Error("identical line views produced an event")
	}
	late := Merge(s, Input{Now: f.AsOf.Add(f.Every + StaleAfter + time.Second), Alerts: f})
	if ev, ok := DiffAlerts(prev, late.Line); !ok || ev.Type != EventFreshness {
		t.Errorf("going stale: %v %v", ev.Type, ok)
	}
}

func applyAlerts(t *testing.T, old *AlertsView, ev Event) *AlertsView {
	switch ev.Type {
	case EventSnapshot:
		v := roundTrip[AlertsView](t, ev.Data)
		return &v
	case EventFreshness:
		v := roundTrip[AlertsView](t, old)
		v.Header = roundTrip[Header](t, ev.Data)
		return &v
	}
	p := roundTrip[AlertsPatch](t, ev.Data)
	v := roundTrip[AlertsView](t, old)
	v.Header = p.Header
	if p.Alerts != nil {
		v.Alerts = applyChanges(v.Alerts, p.Alerts, func(a Alert) string { return a.ID })
		sort.Slice(v.Alerts, func(i, j int) bool { return v.Alerts[i].ID < v.Alerts[j].ID })
	}
	return &v
}

// A station or trip view's header follows trip updates, but its alerts come
// from the last good service-alerts copy. When that feed's polls keep failing
// while trip updates work, the alerts say so themselves: their own asOf and
// stale (#158), on the snapshot, on patches and on freshness events.
func TestViewAlertsCarryTheirOwnFreshness(t *testing.T) {
	s := loadSchedule(t)
	frames := recordedIn(t, "evening")
	in := frames[0]
	in.Trips.Every, in.Alerts.Every = 45*time.Second, 5*time.Minute

	// Both feeds current: the alerts' asOf is the service-alerts copy's.
	fresh := Merge(s, in)
	smt, ride := fresh.Stations["san-mateo"], fresh.Trips["151"]
	for name, v := range map[string]struct {
		h  Header
		af AlertsFreshness
		n  int
	}{"san-mateo": {smt.Header, smt.AlertsFreshness, len(smt.Alerts)}, "151": {ride.Header, ride.AlertsFreshness, len(ride.Alerts)}} {
		if v.n == 0 {
			t.Fatalf("%s: the evening recording's elevator alert is missing", name)
		}
		if v.h.Stale || v.af.AlertsStale || v.af.AlertsAsOf == nil || !v.af.AlertsAsOf.Equal(in.Alerts.AsOf) {
			t.Errorf("%s fresh: header %+v, alerts %+v (alerts feed %s)", name, v.h, v.af, in.Alerts.AsOf)
		}
	}
	// The wire carries the instant in whatever zone the clock is in, so compare
	// instants, not strings (#233).
	var wire struct {
		AlertsAsOf  time.Time `json:"alertsAsOf"`
		AlertsStale *bool     `json:"alertsStale"`
	}
	if b := mustJSON(smt); json.Unmarshal(b, &wire) != nil || !wire.AlertsAsOf.Equal(in.Alerts.AsOf) || wire.AlertsStale == nil || *wire.AlertsStale {
		t.Errorf("station JSON lacks the alerts' freshness: %s", b)
	}

	// Two hours on, trip updates still arrive every 45 s but every alerts poll
	// since has failed: the board is current, its alerts are not.
	later := in
	later.Now = in.Now.Add(2 * time.Hour)
	trips := *in.Trips
	trips.AsOf = later.Now.Add(-20 * time.Second)
	later.Trips = &trips
	old := Merge(s, later)
	v := old.Stations["san-mateo"]
	if v.Stale {
		t.Error("trip updates 20 s old: board stale")
	}
	if len(v.Alerts) == 0 || !v.AlertsStale || v.AlertsAsOf == nil || !v.AlertsAsOf.Equal(in.Alerts.AsOf) {
		t.Errorf("alerts copy 2 h old: %d alerts, %+v, want stale with asOf %s", len(v.Alerts), v.AlertsFreshness, in.Alerts.AsOf)
	}
	if tv := old.Trips["151"]; tv.Stale || !tv.AlertsStale || tv.AlertsAsOf == nil || !tv.AlertsAsOf.Equal(in.Alerts.AsOf) {
		t.Errorf("trip 151: header %+v, alerts %+v", tv.Header, tv.AlertsFreshness)
	}
	rejected := *in.Alerts
	rejected.Rejected = true
	rej := in
	rej.Alerts = &rejected
	if v := Merge(s, rej).Stations["san-mateo"]; !v.AlertsStale {
		t.Error("last alerts poll rejected: station alerts not stale")
	}
	// No alerts copy yet: none, stale, no asOf.
	none := in
	none.Alerts = nil
	if v := Merge(s, none).Stations["san-mateo"]; len(v.Alerts) != 0 || !v.AlertsStale || v.AlertsAsOf != nil {
		t.Errorf("no alerts feed yet: %s", mustJSON(v.AlertsFreshness))
	}

	// The alerts going stale while nothing else changed is a freshness event
	// that carries it, and the client's algorithm gets the next snapshot.
	same := in
	same.Now = in.Now.Add(in.Alerts.Every + StaleAfter + time.Second)
	trips2 := *in.Trips
	trips2.AsOf = same.Now.Add(-time.Second)
	same.Trips = &trips2
	a, b := Merge(s, in), Merge(s, same)
	ev, ok := DiffStation(a.Stations["san-mateo"], b.Stations["san-mateo"])
	if !ok {
		t.Fatal("san-mateo: alerts went stale, no event")
	}
	if got := applyStation(t, a.Stations["san-mateo"], ev); !jsonEqual(t, got, b.Stations["san-mateo"]) || !got.AlertsStale {
		t.Errorf("san-mateo: %s did not carry the alerts going stale\n got %s\nwant %s", ev.Type, mustJSON(got), mustJSON(b.Stations["san-mateo"]))
	}
	ev, ok = DiffTrip(a.Trips["151"], b.Trips["151"])
	if !ok {
		t.Fatal("trip 151: alerts went stale, no event")
	}
	if got := applyTrip(t, a.Trips["151"], ev); !jsonEqual(t, got, b.Trips["151"]) || !got.AlertsStale {
		t.Errorf("trip 151: %s did not carry the alerts going stale", ev.Type)
	}
	// Only the alerts' freshness changed: a freshness event, not a patch.
	onlyAlerts := in
	onlyAlerts.Now = in.Now.Add(time.Second)
	c := Merge(s, onlyAlerts)
	c2 := *c.Stations["san-mateo"]
	c2.AlertsStale = true
	if ev, ok := DiffStation(c.Stations["san-mateo"], &c2); !ok || ev.Type != EventFreshness {
		t.Errorf("only alertsStale changed: %v %v, want a freshness event", ev.Type, ok)
	} else if f := roundTrip[ViewFreshness](t, ev.Data); !f.AlertsStale || f.AlertsAsOf == nil {
		t.Errorf("freshness event %s lacks the alerts part", mustJSON(ev.Data))
	}
}
