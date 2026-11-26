package traffic

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"math/rand/v2"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/paulmach/orb"
	"github.com/paulmach/orb/geojson"
)

// clock is a fake clock the tests move by hand.
type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) Now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) Add(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

var midnight = time.Date(2026, 11, 26, 0, 0, 0, 0, time.UTC)

// fakeFetch serves the same tile for every request and counts them; fail, when
// set, decides per call (1-based) whether to fail and with what.
type fakeFetch struct {
	calls atomic.Int64
	tile  func(Tile) []byte
	fail  func(n int64, t Tile) error
	delay time.Duration // how long a tile that succeeds takes
}

func (f *fakeFetch) Fetch(ctx context.Context, t Tile) ([]byte, error) {
	n := f.calls.Add(1)
	if f.fail != nil {
		if err := f.fail(n, t); err != nil {
			return nil, err
		}
	}
	time.Sleep(f.delay)
	if f.tile != nil {
		return f.tile(t), nil
	}
	return nil, nil
}

func quiet() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func newTest(t *testing.T, f *fakeFetch, c *clock, o Options) *Service {
	t.Helper()
	tile := testTile(t)
	if f.tile == nil {
		f.tile = func(Tile) []byte { return tile }
	}
	o.Fetch = f.Fetch
	o.Now = c.Now
	o.Log = quiet()
	return New(o)
}

type file struct {
	Type        string    `json:"type"`
	AsOf        time.Time `json:"asOf"`
	Source      string    `json:"source"`
	Attribution string    `json:"attribution"`
	Features    []struct {
		Type       string         `json:"type"`
		Properties map[string]int `json:"properties"`
		Geometry   struct {
			Type        string         `json:"type"`
			Coordinates [][][2]float64 `json:"coordinates"`
		} `json:"geometry"`
	} `json:"features"`
}

func parse(t *testing.T, b []byte) file {
	t.Helper()
	var f file
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatalf("not JSON: %v", err)
	}
	return f
}

func TestNoKeyMeansOff(t *testing.T) {
	s := New(Options{Log: quiet()})
	if _, _, ok := s.File(); ok {
		t.Error("a file with no key")
	}
	if h := s.Health(); h.Enabled || h.TilesToday != 0 {
		t.Errorf("no key: %+v", h)
	}
	done := make(chan struct{})
	go func() { s.Run(context.Background()); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("Run didn't return with traffic off")
	}
}

func TestIdleFetchesNothing(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{})
	for range 3 {
		c.Add(3 * time.Minute)
		s.tick(context.Background())
	}
	if n := f.calls.Load(); n != 0 {
		t.Errorf("%d fetches while nobody asked", n)
	}
}

func TestAskingStartsARefresh(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{Every: time.Hour})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go s.Run(ctx)
	if _, _, ok := s.File(); ok {
		t.Error("a file before any refresh")
	}
	deadline := time.Now().Add(2 * time.Second)
	for f.calls.Load() < 25 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	if n := f.calls.Load(); n != 25 {
		t.Fatalf("%d fetches, want 25 without waiting for the hourly tick", n)
	}
	for time.Now().Before(deadline) {
		if _, _, ok := s.File(); ok {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Error("no file after the refresh")
}

func TestTickRefreshesWhileAsked(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{})
	s.File()
	c.Add(3 * time.Minute)
	s.tick(context.Background())
	if n := f.calls.Load(); n != 25 {
		t.Fatalf("%d fetches after a tick with a reader, want 25", n)
	}
	c.Add(16 * time.Minute) // nobody asked for 16 minutes
	s.tick(context.Background())
	if n := f.calls.Load(); n != 25 {
		t.Errorf("%d fetches after the reader left, want still 25", n)
	}
}

func TestFileAfterARefresh(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight.Add(8 * time.Hour)}
	s := newTest(t, f, c, Options{})
	s.File()
	at := c.Now()
	s.refresh(context.Background())
	c.Add(time.Minute)
	body, etag, ok := s.File()
	if !ok || etag == "" {
		t.Fatalf("ok %v etag %q", ok, etag)
	}
	got := parse(t, body)
	if got.Type != "FeatureCollection" || got.Source != "tomtom" || got.Attribution != "© TomTom" {
		t.Errorf("header %+v", got)
	}
	if !got.AsOf.Equal(at) {
		t.Errorf("asOf %v, want %v", got.AsOf, at)
	}
	var steps []int
	for _, ft := range got.Features {
		if ft.Type != "Feature" || ft.Geometry.Type != "MultiLineString" || len(ft.Geometry.Coordinates) == 0 {
			t.Errorf("feature %+v", ft)
		}
		steps = append(steps, ft.Properties["step"])
	}
	if fmt.Sprint(steps) != "[1 3 4]" {
		t.Errorf("steps %v, want [1 3 4] in order", steps)
	}
	if strings.Contains(string(body), "1234567") {
		t.Error("coordinates not rounded to 5 decimals")
	}
}

func TestPartialFailureKeepsTheLastFile(t *testing.T) {
	failing := false
	f, c := &fakeFetch{}, &clock{t: midnight}
	f.fail = func(n int64, t Tile) error {
		if failing && t == Tiles(BBox, Zoom)[16] {
			return errors.New(`tomtom tile 10/165/397: Get "https://api.tomtom.com/x.pbf[query removed]": timeout`)
		}
		return nil
	}
	s := newTest(t, f, c, Options{})
	s.File()
	first := c.Now()
	s.refresh(context.Background())
	before, etag, _ := s.File()
	failing = true
	c.Add(3 * time.Minute)
	s.refresh(context.Background())
	after, etag2, ok := s.File()
	if !ok || !bytes.Equal(before, after) || etag != etag2 {
		t.Fatal("a half-fetched refresh replaced the file")
	}
	if !parse(t, after).AsOf.Equal(first) {
		t.Error("asOf moved")
	}
	h := s.Health()
	if h.LastError == "" {
		t.Error("no LastError")
	}
	if strings.Contains(h.LastError, "?") || strings.Contains(h.LastError, "key=") || strings.Contains(h.LastError, "https://") {
		t.Errorf("LastError carries a URL: %s", h.LastError)
	}
}

func TestRefusalBacksOff(t *testing.T) {
	f, c := &fakeFetch{delay: 20 * time.Millisecond}, &clock{t: midnight}
	f.fail = func(n int64, _ Tile) error {
		if n == 3 {
			return fmt.Errorf("tomtom tile: %w: HTTP 429", ErrRefused)
		}
		return nil
	}
	s := newTest(t, f, c, Options{})
	s.File()
	s.refresh(context.Background())
	// Four at a time: the ones already in flight with the third may finish; nothing after them starts.
	if n := f.calls.Load(); n > fetchConcurrency {
		t.Fatalf("%d fetches after a refusal on the 3rd, want at most %d", n, fetchConcurrency)
	}
	n := f.calls.Load()
	f.fail, f.delay = nil, 0
	for range 4 {
		c.Add(3 * time.Minute)
		s.File()
		s.tick(context.Background())
	}
	if got := f.calls.Load(); got != n {
		t.Errorf("%d fetches in the 12 minutes after a refusal", got-n)
	}
	c.Add(4 * time.Minute) // 16 minutes after
	s.File()
	s.tick(context.Background())
	if got := f.calls.Load(); got != n+25 {
		t.Errorf("after the back-off: %d fetches, want 25", got-n)
	}
}

func TestCapStopsFetching(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{PerDay: 60})
	for range 4 {
		s.File()
		c.Add(3 * time.Minute)
		s.tick(context.Background())
	}
	if n := f.calls.Load(); n != 50 {
		t.Errorf("%d fetches, want 50 (two refreshes) under a cap of 60", n)
	}
	h := s.Health()
	if !h.Capped || h.TilesToday != 50 || h.Cap != 60 {
		t.Errorf("health %+v", h)
	}
	c.t = midnight.Add(24*time.Hour + time.Minute)
	s.File()
	s.tick(context.Background())
	if n := f.calls.Load(); n != 75 {
		t.Errorf("next UTC day: %d fetches, want 75", n)
	}
	if h := s.Health(); h.Capped || h.TilesToday != 25 {
		t.Errorf("next day health %+v", h)
	}
}

func TestSpendAssumedOnStart(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight.Add(12 * time.Hour)}
	s := newTest(t, f, c, Options{})
	if got := s.Health().TilesToday; got != 6000 {
		t.Errorf("TilesToday at noon on start: %d, want 6000", got)
	}
}

func TestOldFileIsNotServed(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{})
	s.File()
	s.refresh(context.Background())
	f.fail = func(int64, Tile) error { return errors.New("down") }
	for range 5 {
		c.Add(3*time.Minute + 12*time.Second)
		s.File()
		s.tick(context.Background())
	}
	if _, _, ok := s.File(); ok {
		t.Error("served a file 16 minutes old")
	}
}

func TestSampleInReplay(t *testing.T) {
	sample, err := os.ReadFile("../../testdata/traffic/illustrative.json")
	if err != nil {
		t.Fatal(err)
	}
	c := &clock{t: midnight}
	s := New(Options{Sample: sample, Now: c.Now, Log: quiet()})
	c.Add(time.Hour)
	body, etag, ok := s.File()
	if !ok || etag == "" || !bytes.Equal(body, sample) {
		t.Fatal("sample not served as it is")
	}
	if got := parse(t, body); got.Source != "replay" || got.Attribution != "Illustrative" || len(got.Features) == 0 {
		t.Errorf("sample %+v", got)
	}
	if h := s.Health(); h.Enabled || h.TilesToday != 0 {
		t.Errorf("replay: %+v", h)
	}
	if len(sample) > 20<<10 {
		t.Errorf("sample %d bytes, over 20 KB", len(sample))
	}
}

func TestFileFitsTheBudget(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	dense := map[Tile][]byte{}
	for _, tl := range Tiles(BBox, Zoom) {
		var fs []*geojson.Feature
		for range 400 {
			x, y := r.Float64()*3000, r.Float64()*4000
			var ls orb.LineString
			for k := range 60 {
				ls = append(ls, orb.Point{x + float64(k)*15, y + r.Float64()*20})
			}
			ft := geojson.NewFeature(ls)
			ft.Properties = geojson.Properties{"traffic_level": r.Float64() * 0.7}
			fs = append(fs, ft)
		}
		dense[tl] = tileWith(t, LayerName, fs...)
	}
	f, c := &fakeFetch{tile: func(tl Tile) []byte { return dense[tl] }}, &clock{t: midnight}
	s := newTest(t, f, c, Options{})
	s.File()
	s.refresh(context.Background())
	body, _, ok := s.File()
	if !ok {
		t.Fatalf("no file: %s", s.Health().LastError)
	}
	var gz bytes.Buffer
	w := gzip.NewWriter(&gz)
	w.Write(body)
	w.Close()
	if gz.Len() > Budget {
		t.Errorf("file is %d bytes gzipped, over %d", gz.Len(), Budget)
	}
	if len(parse(t, body).Features) == 0 {
		t.Error("budget met by dropping everything")
	}
}

// lineLength is the length in metres (equirectangular, fine at this scale).
func lineLength(l [][2]float64) float64 {
	sum := 0.0
	for i := 1; i < len(l); i++ {
		lat := (l[i][1] + l[i-1][1]) / 2 * math.Pi / 180
		dx := (l[i][0] - l[i-1][0]) * math.Cos(lat) * 111320
		dy := (l[i][1] - l[i-1][1]) * 111320
		sum += math.Hypot(dx, dy)
	}
	return sum
}

func TestRoadAcrossTwoTilesIsNotDoubled(t *testing.T) {
	// One straight road along y=2000 from x=1000 in 10/163/395 to x=3000 in its east neighbour. Each tile
	// carries a margin's worth of the other side (as TomTom's default margin of 0.1 would), so only the clip
	// keeps it from being drawn twice.
	west, east := Tile{10, 163, 395}, Tile{10, 164, 395}
	f, c := &fakeFetch{tile: func(tl Tile) []byte {
		var ls orb.LineString
		switch tl {
		case west:
			ls = orb.LineString{{1000, 2000}, {4096 + 410, 2000}}
		case east:
			ls = orb.LineString{{-410, 2000}, {3000, 2000}}
		default:
			return tileWith(t, LayerName)
		}
		ft := geojson.NewFeature(ls)
		ft.Properties = geojson.Properties{"traffic_level": 0.3}
		return tileWith(t, LayerName, ft)
	}}, &clock{t: midnight}
	s := newTest(t, f, c, Options{})
	s.File()
	s.refresh(context.Background())
	body, _, ok := s.File()
	if !ok {
		t.Fatal("no file")
	}
	total := 0.0
	for _, ft := range parse(t, body).Features {
		for _, l := range ft.Geometry.Coordinates {
			total += lineLength(l)
		}
	}
	a, b := toWGS84(west, 4096, orb.Point{1000, 2000}), toWGS84(east, 4096, orb.Point{3000, 2000})
	want := lineLength([][2]float64{a, b})
	if math.Abs(total-want)/want > 0.01 {
		t.Errorf("drawn %.0f m of a %.0f m road", total, want)
	}
}

func TestFileCarriesTomTomsCaption(t *testing.T) {
	var asked atomic.Int64
	caption := func(context.Context) (string, error) { asked.Add(1); return "©TomTom", nil }
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{Caption: caption})
	s.File()
	s.refresh(context.Background())
	body, _, _ := s.File()
	if got := parse(t, body).Attribution; got != "©TomTom" {
		t.Errorf("attribution %q, want TomTom's caption", got)
	}
	c.Add(3 * time.Minute)
	s.refresh(context.Background())
	if n := asked.Load(); n != 1 {
		t.Errorf("caption asked %d times in one day, want 1", n)
	}
	c.Add(24 * time.Hour)
	s.File()
	s.refresh(context.Background())
	if n := asked.Load(); n != 2 {
		t.Errorf("caption asked %d times over two days, want 2", n)
	}
}

func TestCaptionFailureKeepsTheDefault(t *testing.T) {
	f, c := &fakeFetch{}, &clock{t: midnight}
	s := newTest(t, f, c, Options{Caption: func(context.Context) (string, error) { return "", errors.New("down") }})
	s.File()
	s.refresh(context.Background())
	body, _, ok := s.File()
	if !ok || parse(t, body).Attribution != "© TomTom" {
		t.Errorf("ok %v attribution %q", ok, parse(t, body).Attribution)
	}
}
