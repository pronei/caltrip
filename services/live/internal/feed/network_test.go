package feed

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
)

func TestKinds(t *testing.T) {
	if len(Kinds) != 3 {
		t.Errorf("Kinds is Caltrain's three, got %v", Kinds)
	}
	for _, k := range append(append([]Kind{}, Kinds...), NetworkKinds...) {
		if got, want := k.Costs511(), k != BARTTripUpdates; got != want {
			t.Errorf("%s.Costs511() = %v", k, got)
		}
	}
}

func TestHTTPRegionalAsksForRG(t *testing.T) {
	_, body := load(t, VehiclePositions)
	var got []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.URL.Path+"?"+r.URL.RawQuery)
		w.Write(body)
	}))
	defer srv.Close()
	h := &HTTP{BaseURL: srv.URL, Keys: NewKeyPool([]string{"k1", "k2"}, 60)}
	if _, err := h.Fetch(context.Background(), VehiclePositions); err != nil {
		t.Fatal(err)
	}
	if _, err := h.Fetch(context.Background(), RegionalVehiclePositions); err != nil {
		t.Fatal(err)
	}
	if _, err := h.Fetch(context.Background(), RegionalTripUpdates); err != nil {
		t.Fatal(err)
	}
	want := []string{"/vehiclepositions?agency=CT&api_key=k1", "/vehiclepositions?agency=RG&api_key=k2", "/tripupdates?agency=RG&api_key=k1"}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("requests %v, want %v", got, want)
	}
	if _, err := h.Fetch(context.Background(), BARTTripUpdates); err == nil {
		t.Error("511 was asked for BART's own feed")
	}
}

func TestOpenNeedsNoKey(t *testing.T) {
	var got string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r.URL.RawQuery
		w.Write([]byte("feed"))
	}))
	defer srv.Close()
	o := &Open{URL: srv.URL + "/gtfsrt/tripupdate.aspx"}
	b, err := o.Fetch(context.Background(), BARTTripUpdates)
	if err != nil || string(b) != "feed" {
		t.Fatalf("Fetch = %q, %v", b, err)
	}
	if strings.Contains(got, "api_key") {
		t.Errorf("query %q carries a key", got)
	}
}

// countingReader counts the bytes read through it.
type countingReader struct {
	r io.Reader
	n int
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.n += n
	return n, err
}

type zeros struct{}

func (zeros) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func TestBodyOverLimitIsRefused(t *testing.T) {
	c := &countingReader{r: zeros{}}
	if _, err := readBody(c, -1, MaxBody); err == nil {
		t.Fatal("an endless body was read")
	}
	if c.n > MaxBody+1 {
		t.Errorf("read %d bytes, at most %d allowed", c.n, MaxBody+1)
	}
	// A Content-Length over the limit is refused unread.
	c = &countingReader{r: zeros{}}
	if _, err := readBody(c, MaxBody+1, MaxBody); err == nil || c.n != 0 {
		t.Errorf("declared oversize body: err %v, read %d", err, c.n)
	}
	// Over HTTP, from servers streaming just past each kind's limit.
	serve := func(n int) *httptest.Server {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			buf := make([]byte, 1<<16)
			for sent := 0; sent < n; sent += len(buf) {
				if _, err := w.Write(buf); err != nil {
					return
				}
			}
		}))
		t.Cleanup(srv.Close)
		return srv
	}
	if _, err := (&Open{URL: serve(MaxBody + 1<<16).URL}).Fetch(context.Background(), BARTTripUpdates); err == nil {
		t.Error("an oversize BART response was accepted")
	}
	big := serve(MaxRegionalBody + 1<<16)
	if _, err := (&HTTP{BaseURL: big.URL, Keys: NewKeyPool([]string{"k"}, 60)}).Fetch(context.Background(), RegionalTripUpdates); err == nil {
		t.Error("an oversize regional response was accepted")
	}
	// A regional response bigger than Caltrain's limit but inside its own is read.
	if _, err := (&HTTP{BaseURL: serve(MaxBody + 1<<16).URL, Keys: NewKeyPool([]string{"k"}, 60)}).Fetch(context.Background(), RegionalVehiclePositions); err != nil {
		t.Errorf("a regional response inside its limit: %v", err)
	}
}

// The limits keep a decode inside the Machine: decoding costs about 12.5 times the body
// (BenchmarkRegionalDecode), and the Machine has 256 MB under a 200 MiB GOMEMLIMIT.
func TestBodyLimitsFitTheMachine(t *testing.T) {
	for _, k := range append(append([]Kind{}, Kinds...), NetworkKinds...) {
		if heap := 12.5 * float64(k.MaxBody()); heap > 100<<20 {
			t.Errorf("%s: a %d-byte body could take %.0f MB to decode", k, k.MaxBody(), heap/1e6)
		}
	}
	if RegionalTripUpdates.MaxBody() < 10*553456 {
		t.Error("the regional limit leaves under 10x the largest response measured (553 KB)")
	}
}

func TestTruncatedProtobufIsAnError(t *testing.T) {
	_, b := load(t, TripUpdates)
	if _, err := Decode(b[:len(b)/2]); err == nil {
		t.Error("half a feed decoded")
	}
	if _, err := Decode(b); err != nil {
		t.Errorf("the whole feed: %v", err)
	}
}

func entity(id, route string) *gtfs.FeedEntity {
	return &gtfs.FeedEntity{Id: &id, TripUpdate: &gtfs.TripUpdate{Trip: &gtfs.TripDescriptor{RouteId: &route}}}
}

func TestKeepDropsOtherRoutes(t *testing.T) {
	lon, lat := float32(-121.9), float32(37.3)
	route := "SC:22"
	m := &gtfs.FeedMessage{Entity: []*gtfs.FeedEntity{
		entity("1", "SC:Blue"),
		entity("2", "SC:22"),
		{Id: &route, Vehicle: &gtfs.VehiclePosition{Trip: &gtfs.TripDescriptor{RouteId: &route}, Position: &gtfs.Position{Longitude: &lon, Latitude: &lat}}},
	}}
	kept, dropped := Keep(m, func(r string) bool { return r == "SC:Blue" })
	if kept != 1 || dropped != 2 || len(m.Entity) != 1 || m.Entity[0].GetId() != "1" {
		t.Errorf("kept %d, dropped %d, %d left", kept, dropped, len(m.Entity))
	}
}

func TestValidateNetworkKinds(t *testing.T) {
	ts := uint64(1795712400)
	now := time.Unix(int64(ts), 0)
	pos := func(id string, lon, lat float32) *gtfs.FeedEntity {
		trip := "nobody-knows-" + id
		return &gtfs.FeedEntity{Id: &id, Vehicle: &gtfs.VehiclePosition{Trip: &gtfs.TripDescriptor{TripId: &trip}, Position: &gtfs.Position{Longitude: &lon, Latitude: &lat}}}
	}
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{Timestamp: &ts}, Entity: []*gtfs.FeedEntity{
		pos("in", -122.4, 37.7), pos("la", -118.2, 34.05), pos("null-island", 0, 0),
	}}
	// No known-trips check: no trip here is in Caltrain's schedule.
	rep, err := Validate(m, RegionalVehiclePositions, known{}, now, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Entity) != 1 || m.Entity[0].GetId() != "in" || rep.Dropped != 2 {
		t.Errorf("kept %d, dropped %d", len(m.Entity), rep.Dropped)
	}
	old := ts - 2*3600
	m.Header.Timestamp = &old
	if _, err := Validate(m, BARTTripUpdates, known{}, now, time.Time{}); err == nil {
		t.Error("a two-hour-old BART feed was accepted")
	}
}

func TestMux(t *testing.T) {
	mux := Mux{BARTTripUpdates: &Open{URL: "http://127.0.0.1:1"}}
	if _, err := mux.Fetch(context.Background(), TripUpdates); !errors.Is(err, ErrNoSource) {
		t.Errorf("a kind with no source: %v", err)
	}
}

func TestReplayWithoutNewFiles(t *testing.T) {
	r, err := LoadReplay("../../testdata/evening", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.Fetch(context.Background(), RegionalTripUpdates); !errors.Is(err, ErrNoSource) {
		t.Errorf("regional from an old recording: %v", err)
	}
	b, err := r.Fetch(context.Background(), TripUpdates)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Decode(b); err != nil {
		t.Error(err)
	}
}

func TestReplayBay(t *testing.T) {
	const dir = "../../testdata/bay"
	r, err := LoadReplay(dir, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range append(append([]Kind{}, Kinds...), NetworkKinds...) {
		b, err := r.Fetch(context.Background(), k)
		if err != nil {
			t.Fatalf("%s: %v", k, err)
		}
		if _, err := Decode(b); err != nil {
			t.Errorf("%s: %v", k, err)
		}
	}
}
