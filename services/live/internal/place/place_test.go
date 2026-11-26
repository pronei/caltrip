package place

import (
	"math"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/netdata"
)

const (
	lat0 = 37.4
	lon0 = -122.0
)

// metres → degrees around (lon0, lat0), on the same projection netdata measures with.
var (
	mPerDegLat = netdata.Distance([2]float64{lon0, lat0}, [2]float64{lon0, lat0 + 1})
	mPerDegLon = netdata.Distance([2]float64{lon0, lat0}, [2]float64{lon0 + 1, lat0})
)

func pt(eastM, northM float64) [2]float64 {
	return [2]float64{lon0 + eastM/mPerDegLon, lat0 + northM/mPerDegLat}
}

// line is a test line through points given in metres east and north of (lon0, lat0).
func line(t *testing.T, pts ...[2]float64) *netdata.Line {
	t.Helper()
	l := &netdata.Line{ID: "test"}
	for _, p := range pts {
		l.Shape = append(l.Shape, pt(p[0], p[1]))
	}
	l = netdata.Measured(l)
	l.LengthM = l.Cum()[len(l.Cum())-1]
	return l
}

// straight: 10 km due east, stops at 0, 4,000 and 10,000 m.
func straight(t *testing.T) *netdata.Line {
	l := line(t, [2]float64{0, 0}, [2]float64{10000, 0})
	l.Stops = []netdata.Stop{{Station: "a", AlongM: 0}, {Station: "b", AlongM: 4000}, {Station: "c", AlongM: 10000}}
	return l
}

func near(t *testing.T, what string, got, want, tol float64) {
	t.Helper()
	if math.IsNaN(got) || math.Abs(got-want) > tol {
		t.Errorf("%s = %.2f, want %.2f ± %.0f", what, got, want, tol)
	}
}

func TestAlongOnTheLine(t *testing.T) {
	l := straight(t)
	p := pt(3000, 40)
	along, off := Along(l, p[0], p[1], -1)
	near(t, "alongM", along, 3000, 5)
	near(t, "offM", off, 40, 2)
}

func TestAlongPastTheEnds(t *testing.T) {
	l := straight(t)
	p := pt(-300, 0)
	along, off := Along(l, p[0], p[1], -1)
	near(t, "alongM before the start", along, 0, 1)
	near(t, "offM before the start", off, 300, 2)
}

func TestAlongHairpinUsesHint(t *testing.T) {
	// Out 1 km east, then back 1 km west 10 m to the north.
	l := line(t, [2]float64{0, 0}, [2]float64{1000, 0}, [2]float64{1000, 10}, [2]float64{0, 10})
	p := pt(300, 5)
	along, _ := Along(l, p[0], p[1], 200)
	near(t, "hint 200", along, 300, 5)
	along, _ = Along(l, p[0], p[1], 1800)
	near(t, "hint 1,800", along, 1710, 5)
}

var t0 = time.Date(2026, 11, 27, 12, 0, 0, 0, time.UTC)

func TestBetween(t *testing.T) {
	prevAt, nextAt := t0, t0.Add(6*time.Minute)
	near(t, "+3 min", Between(4000, prevAt, 10000, nextAt, t0.Add(3*time.Minute)), 7000, 0.001)
	near(t, "before prevAt", Between(4000, prevAt, 10000, nextAt, t0.Add(-time.Minute)), 4000, 0)
	near(t, "after nextAt", Between(4000, prevAt, 10000, nextAt, t0.Add(9*time.Minute)), 10000, 0)
	near(t, "reverse, +3 min", Between(10000, prevAt, 4000, nextAt, t0.Add(3*time.Minute)), 7000, 0.001)
}

func TestBetweenNextAtBeforePrevAt(t *testing.T) {
	got := Between(4000, t0, 10000, t0.Add(-time.Minute), t0)
	near(t, "out of order", got, 10000, 0)
	near(t, "equal times", Between(4000, t0, 10000, t0, t0), 10000, 0)
}

func TestApproachPacedByTheNextSegment(t *testing.T) {
	now, nextAt := t0, t0.Add(60*time.Second)
	near(t, "60 s at 0.05 s/m", Approach(10000, nextAt, now, 0.05, 4000), 8800, 0.001)
	near(t, "limitM nearer", Approach(10000, nextAt, now, 0.05, 9500), 9500, 0)
	near(t, "reverse", Approach(4000, nextAt, now, 0.05, 10000), 5200, 0.001)
	near(t, "already due", Approach(10000, t0.Add(-time.Minute), now, 0.05, 4000), 10000, 0)
	near(t, "no stop before", Approach(10000, nextAt, now, 0.05, 10000), 10000, 0)
}

func TestApproachDefaultPace(t *testing.T) {
	near(t, "pace 0, 100 s", Approach(4000, t0.Add(100*time.Second), t0, 0, 0), 2900, 0.001)
}

func at(m int) time.Time { return t0.Add(time.Duration(m) * time.Minute) }

func TestMemoryFirstSeenHasNoPrevious(t *testing.T) {
	m := NewMemory()
	if _, ok := m.Observe("t1", []StopTime{{"a", at(0)}, {"b", at(4)}}); ok {
		t.Error("a trip seen once has a previous stop")
	}
}

func TestMemoryStopDropsOff(t *testing.T) {
	m := NewMemory()
	m.Observe("t1", []StopTime{{"a", at(0)}, {"b", at(4)}})
	left, ok := m.Observe("t1", []StopTime{{"b", at(5)}})
	if !ok || left.Station != "a" || !left.At.Equal(at(0)) {
		t.Errorf("left %+v, %v", left, ok)
	}
	// It stays the stop left until the next one drops off.
	left, ok = m.Observe("t1", []StopTime{{"b", at(5)}, {"c", at(9)}})
	if !ok || left.Station != "a" {
		t.Errorf("then %+v, %v", left, ok)
	}
	left, ok = m.Observe("t1", []StopTime{{"c", at(9)}})
	if !ok || left.Station != "b" || !left.At.Equal(at(5)) {
		t.Errorf("after b: %+v, %v", left, ok)
	}
}

func TestMemoryKeepsLastExpectedTime(t *testing.T) {
	m := NewMemory()
	m.Observe("t1", []StopTime{{"a", at(0)}, {"b", at(4)}})
	m.Observe("t1", []StopTime{{"a", at(1)}, {"b", at(4)}})
	left, ok := m.Observe("t1", []StopTime{{"b", at(5)}})
	if !ok || !left.At.Equal(at(1)) {
		t.Errorf("left %+v, %v; want a at 12:01", left, ok)
	}
}

func TestMemorySeveralDropAtOnce(t *testing.T) {
	m := NewMemory()
	m.Observe("t1", []StopTime{{"a", at(0)}, {"b", at(4)}, {"c", at(8)}})
	left, ok := m.Observe("t1", []StopTime{{"c", at(8)}})
	if !ok || left.Station != "b" {
		t.Errorf("left %+v, %v; want b, the last to drop", left, ok)
	}
}

func TestMemoryForget(t *testing.T) {
	m := NewMemory()
	now := t0
	m.Now = func() time.Time { return now }
	m.Observe("old", []StopTime{{"a", at(0)}, {"b", at(4)}})
	now = t0.Add(10 * time.Minute)
	m.Observe("new", []StopTime{{"a", at(10)}, {"b", at(14)}})
	m.Forget(t0.Add(5 * time.Minute))
	if m.Len() != 1 {
		t.Fatalf("%d trips remembered, want 1", m.Len())
	}
	if _, ok := m.Observe("old", []StopTime{{"b", at(5)}}); ok {
		t.Error("a forgotten trip still has a previous stop")
	}
}
