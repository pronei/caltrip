package feed

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

const recording = "../../testdata/recorded/20261024T054624Z"

type known map[string]bool

func (k known) KnownTrip(id string) bool { return k[id] }

func load(t *testing.T, k Kind) (*gtfs.FeedMessage, []byte) {
	t.Helper()
	b, err := os.ReadFile(recording + "/" + string(k) + ".pb")
	if err != nil {
		t.Fatal(err)
	}
	m, err := Decode(b)
	if err != nil {
		t.Fatal(err)
	}
	return m, b
}

func tripsIn(m *gtfs.FeedMessage) known {
	k := known{}
	for _, e := range m.Entity {
		if tu := e.GetTripUpdate(); tu != nil {
			k[tu.GetTrip().GetTripId()] = true
		}
		if v := e.GetVehicle(); v != nil {
			k[v.GetTrip().GetTripId()] = true
		}
	}
	return k
}

func TestValidateRecorded(t *testing.T) {
	for _, k := range Kinds {
		m, _ := load(t, k)
		now := time.Unix(int64(m.GetHeader().GetTimestamp()), 0).Add(10 * time.Second)
		n := len(m.Entity)
		rep, err := Validate(m, k, tripsIn(m), now, time.Time{})
		if err != nil {
			t.Fatalf("%s: %v", k, err)
		}
		if rep.Dropped != 0 || len(m.Entity) != n {
			t.Errorf("%s: dropped %d of %d", k, rep.Dropped, n)
		}
	}
}

func TestValidateRejects(t *testing.T) {
	m0, _ := load(t, TripUpdates)
	ts := time.Unix(int64(m0.GetHeader().GetTimestamp()), 0)
	trips := tripsIn(m0)

	clone := func() *gtfs.FeedMessage { return proto.Clone(m0).(*gtfs.FeedMessage) }
	cases := []struct {
		name     string
		msg      func() *gtfs.FeedMessage
		trips    known
		now      time.Time
		lastGood time.Time
		want     string
	}{
		{"no timestamp", func() *gtfs.FeedMessage { m := clone(); m.Header.Timestamp = nil; return m }, trips, ts, time.Time{}, "missing"},
		{"from the future", clone, trips, ts.Add(-10 * time.Minute), time.Time{}, "ahead"},
		{"too old", clone, trips, ts.Add(2 * time.Hour), time.Time{}, "old"},
		{"older than last good", clone, trips, ts, ts.Add(time.Second), ErrRegressed.Error()},
		{"schedule mismatch", clone, known{}, ts, time.Time{}, "missing from the schedule"},
		{"differential", func() *gtfs.FeedMessage {
			m := clone()
			m.Header.Incrementality = gtfs.FeedHeader_DIFFERENTIAL.Enum()
			return m
		}, trips, ts, time.Time{}, "DIFFERENTIAL"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := Validate(c.msg(), TripUpdates, c.trips, c.now, c.lastGood)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, want %q", err, c.want)
			}
		})
	}

	// Same timestamp as the last good feed is fine: 511 had nothing new.
	if _, err := Validate(clone(), TripUpdates, trips, ts, ts); err != nil {
		t.Errorf("same timestamp rejected: %v", err)
	}
}

func TestValidateDropsAFewUnknownTrips(t *testing.T) {
	m, _ := load(t, TripUpdates)
	trips := tripsIn(m)
	if len(trips) < 3 {
		t.Skip("recording too small")
	}
	var dropped string
	for id := range trips {
		dropped = id
		break
	}
	delete(trips, dropped)
	n := len(m.Entity)
	rep, err := Validate(m, TripUpdates, trips, time.Unix(int64(m.GetHeader().GetTimestamp()), 0), time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	if rep.Dropped != 1 || len(m.Entity) != n-1 || rep.UnknownTrips[0] != dropped {
		t.Errorf("report %+v, %d entities left of %d", rep, len(m.Entity), n)
	}
}

func TestDecodeGarbage(t *testing.T) {
	for _, b := range [][]byte{nil, []byte("<html>quota exceeded</html>"), []byte(`{"error":"bad key"}`)} {
		if _, err := Decode(b); err == nil {
			t.Errorf("decoded %q", b)
		}
	}
}

func TestHTTPFetch(t *testing.T) {
	_, body := load(t, VehiclePositions)
	var gotQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.Path + "?" + r.URL.RawQuery
		w.Header().Set("RateLimit-Remaining", "41")
		w.Write(body)
	}))
	defer srv.Close()
	remaining := -1
	h := &HTTP{BaseURL: srv.URL, Keys: NewKeyPool([]string{"k3y"}, 60), RateLimitRemaining: func(n int) { remaining = n }}
	b, err := h.Fetch(context.Background(), VehiclePositions)
	if err != nil {
		t.Fatal(err)
	}
	if string(b) != string(body) || remaining != 41 {
		t.Errorf("body %d bytes, remaining %d", len(b), remaining)
	}
	if gotQuery != "/vehiclepositions?agency=CT&api_key=k3y" {
		t.Errorf("request %s", gotQuery)
	}
}

func TestHTTPErrorsDoNotLeakKey(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	h := &HTTP{BaseURL: srv.URL, Keys: NewKeyPool([]string{"s3cret-key"}, 60)}
	_, err := h.Fetch(context.Background(), TripUpdates)
	if err == nil || !strings.Contains(err.Error(), "429") || strings.Contains(err.Error(), "s3cret") {
		t.Errorf("429: %v", err)
	}
	srv.Close() // now the connection is refused
	_, err = h.Fetch(context.Background(), TripUpdates)
	if err == nil || strings.Contains(err.Error(), "s3cret") {
		t.Errorf("refused: %v", err)
	}
}

func TestReplayClock(t *testing.T) {
	wall := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
	now := func() time.Time { return wall }
	r, err := LoadReplay("../../testdata/recorded", now)
	if err != nil {
		t.Fatal(err)
	}
	if r.Frames() < 2 {
		t.Fatalf("%d frames", r.Frames())
	}
	first := r.frames[0].at
	if !r.Now().Equal(first) {
		t.Fatalf("virtual now %s, want first recording %s", r.Now(), first)
	}
	ts := func() time.Time {
		b, _ := r.Fetch(context.Background(), TripUpdates)
		m, err := Decode(b)
		if err != nil {
			t.Fatal(err)
		}
		return time.Unix(int64(m.GetHeader().GetTimestamp()), 0)
	}
	if !ts().Equal(first) {
		t.Errorf("first fetch is not the first frame")
	}
	wall = wall.Add(r.frames[1].at.Sub(first))
	if !ts().Equal(r.frames[1].at) {
		t.Errorf("after one gap, fetch is not the second frame")
	}
	wall = wall.Add(r.span)
	if r.Now().After(first.Add(r.span)) {
		t.Errorf("virtual clock did not wrap: %s", r.Now())
	}
}
