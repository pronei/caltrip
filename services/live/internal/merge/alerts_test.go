package merge

import (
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
