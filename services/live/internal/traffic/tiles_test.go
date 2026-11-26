package traffic

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"math"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/paulmach/orb"
	"github.com/paulmach/orb/encoding/mvt"
	"github.com/paulmach/orb/geojson"
	"github.com/paulmach/orb/maptile"
)

var update = flag.Bool("update", false, "rewrite testdata/traffic/tile.pbf from the hand-written lines")

const tilePath = "../../testdata/traffic/tile.pbf"

// testTile is the hand-built tile: four horizontal lines across a z10 tile, in
// tile units (extent 4096), at 0.9, 0.6 and 0.2 of free flow and one closed. It
// is written by hand, not taken from TomTom.
func testTile(t testing.TB) []byte {
	t.Helper()
	line := func(y float64, props geojson.Properties) *geojson.Feature {
		f := geojson.NewFeature(orb.LineString{{100, y}, {2000, y}, {3900, y}})
		f.Properties = props
		return f
	}
	l := &mvt.Layer{Name: LayerName, Version: 2, Extent: 4096, Features: []*geojson.Feature{
		line(500, geojson.Properties{"road_type": "Motorway", "traffic_level": 0.9}),
		line(1500, geojson.Properties{"road_type": "Motorway", "traffic_level": 0.6}),
		line(2500, geojson.Properties{"road_type": "Major road", "traffic_level": 0.2}),
		line(3500, geojson.Properties{"road_type": "Major road", "traffic_level": 0.0, "road_closure": true}),
	}}
	b, err := mvt.Marshal(mvt.Layers{l})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// tileWith encodes features (tile units) in one layer of the given name.
func tileWith(t testing.TB, name string, fs ...*geojson.Feature) []byte {
	t.Helper()
	b, err := mvt.Marshal(mvt.Layers{{Name: name, Version: 2, Extent: 4096, Features: fs}})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestCommittedTileMatchesTheHandWrittenLines(t *testing.T) {
	want := testTile(t)
	if *update {
		if err := os.WriteFile(tilePath, want, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	got, err := os.ReadFile(tilePath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatal("testdata/traffic/tile.pbf differs from testTile; run go test ./internal/traffic -run Committed -update")
	}
}

func TestTilesForTheBay(t *testing.T) {
	ts := Tiles(BBox, Zoom)
	if len(ts) != 25 {
		t.Fatalf("%d tiles, want 25", len(ts))
	}
	i := 0
	for y := 394; y <= 398; y++ {
		for x := 162; x <= 166; x++ {
			if ts[i] != (Tile{Z: 10, X: x, Y: y}) {
				t.Fatalf("tile %d is %v, want 10/%d/%d", i, ts[i], x, y)
			}
			i++
		}
	}
}

func TestStepOf(t *testing.T) {
	for _, c := range []struct {
		level  float64
		closed bool
		step   Step
		ok     bool
	}{
		{0.80, false, 0, false}, {0.75, false, 0, false}, {0.74, false, 1, true}, {0.5, false, 1, true},
		{0.49, false, 2, true}, {0.25, false, 2, true}, {0.24, false, 3, true}, {0, false, 3, true},
		{0.9, true, 4, true}, {0, true, 4, true},
	} {
		s, ok := StepOf(c.level, c.closed)
		if s != c.step || ok != c.ok {
			t.Errorf("StepOf(%v, %v) = %v, %v; want %v, %v", c.level, c.closed, s, ok, c.step, c.ok)
		}
	}
}

func TestRequestShape(t *testing.T) {
	var path, roadTypes, margin, key, tags, enc string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		q := r.URL.Query()
		roadTypes, margin, key, tags = q.Get("roadTypes"), q.Get("margin"), q.Get("key"), q.Get("tags")
		enc = r.Header.Get("Accept-Encoding")
		w.Write(testTile(t))
	}))
	defer srv.Close()
	f := &Fetcher{BaseURL: srv.URL, Key: "s3cret"}
	b, err := f.Fetch(context.Background(), Tile{10, 163, 395})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(b, testTile(t)) {
		t.Error("body changed on the way")
	}
	if path != "/traffic/map/4/tile/flow/relative/10/163/395.pbf" {
		t.Errorf("path %s", path)
	}
	if roadTypes != "[0,1,2]" || margin != "0" || key != "s3cret" || tags != "[road_type,traffic_level,road_closure]" {
		t.Errorf("query roadTypes=%s margin=%s key=%s tags=%s", roadTypes, margin, key, tags)
	}
	if enc != "gzip" {
		t.Errorf("Accept-Encoding %q", enc)
	}
}

func TestGzippedBodiesAreDecoded(t *testing.T) {
	gz, err := mvt.MarshalGzipped(mvt.Layers{{Name: LayerName, Version: 2, Extent: 4096}})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Encoding", "gzip")
		w.Write(gz)
	}))
	defer srv.Close()
	b, err := (&Fetcher{BaseURL: srv.URL, Key: "k"}).Fetch(context.Background(), Tile{10, 163, 395})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Reduce(b, Tile{10, 163, 395}); err != nil {
		t.Errorf("decoded body doesn't reduce: %v", err)
	}
}

func TestErrorsNeverCarryTheKey(t *testing.T) {
	const key = "TOPsecret-KEY-123"
	check := func(name string, err error) {
		t.Helper()
		if err == nil {
			t.Fatalf("%s: no error", name)
		}
		if s := err.Error(); strings.Contains(s, key) || strings.Contains(s, "key=") || strings.Contains(s, "?") {
			t.Errorf("%s: error carries the query: %s", name, s)
		}
	}
	tile := Tile{10, 163, 395}

	hang := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-r.Context().Done()
	}))
	defer hang.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	_, err := (&Fetcher{BaseURL: hang.URL, Key: key}).Fetch(ctx, tile)
	check("timeout", err)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			c.Close()
		}
	}()
	defer ln.Close()
	_, err = (&Fetcher{BaseURL: "http://" + ln.Addr().String(), Key: key}).Fetch(context.Background(), tile)
	check("closed connection", err)

	boom := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "echo "+r.URL.String(), http.StatusInternalServerError)
	}))
	defer boom.Close()
	_, err = (&Fetcher{BaseURL: boom.URL, Key: key}).Fetch(context.Background(), tile)
	check("500", err)

	_, err = (&Fetcher{BaseURL: "http://bad host%zz", Key: key}).Fetch(context.Background(), tile)
	check("bad base URL", err)
}

func TestRefusalsAreErrRefused(t *testing.T) {
	for _, code := range []int{http.StatusForbidden, http.StatusTooManyRequests} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) }))
		_, err := (&Fetcher{BaseURL: srv.URL, Key: "k"}).Fetch(context.Background(), Tile{10, 163, 395})
		srv.Close()
		if !errors.Is(err, ErrRefused) {
			t.Errorf("%d: %v is not ErrRefused", code, err)
		}
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(500) }))
	defer srv.Close()
	if _, err := (&Fetcher{BaseURL: srv.URL, Key: "k"}).Fetch(context.Background(), Tile{10, 163, 395}); errors.Is(err, ErrRefused) {
		t.Error("a 500 is not a refusal")
	}
}

func TestReduceKeepsOnlySlowRoads(t *testing.T) {
	b, err := os.ReadFile(tilePath)
	if err != nil {
		t.Fatal(err)
	}
	segs, err := Reduce(b, Tile{10, 163, 395})
	if err != nil {
		t.Fatal(err)
	}
	var steps []Step
	for _, s := range segs {
		steps = append(steps, s.Step)
	}
	if len(steps) != 3 || steps[0] != 1 || steps[1] != 3 || steps[2] != 4 {
		t.Errorf("steps %v, want [1 3 4]", steps)
	}
}

func near(a, b [2]float64) bool { return math.Abs(a[0]-b[0]) < 1e-4 && math.Abs(a[1]-b[1]) < 1e-4 }

func pt(p orb.Point) [2]float64 { return [2]float64{p[0], p[1]} }

func TestReduceProjectsToTheTile(t *testing.T) {
	tile := Tile{10, 163, 395}
	f := geojson.NewFeature(orb.LineString{{0, 0}, {2048, 2048}})
	f.Properties = geojson.Properties{"traffic_level": 0.1}
	segs, err := Reduce(tileWith(t, LayerName, f), tile)
	if err != nil || len(segs) != 1 {
		t.Fatalf("%v %v", segs, err)
	}
	mt := maptile.New(163, 395, 10)
	nw := pt(mt.Bound().LeftTop())
	centre := pt(maptile.New(2*163+1, 2*395+1, 11).Bound().LeftTop())
	l := segs[0].Line
	if !near(l[0], nw) || !near(l[len(l)-1], centre) {
		t.Errorf("line %v, want %v to %v", l, nw, centre)
	}
}

func TestReduceClipsToTheTile(t *testing.T) {
	tile := Tile{10, 163, 395}
	f := geojson.NewFeature(orb.LineString{{2048, 2048}, {4096 + 200, 2048}})
	f.Properties = geojson.Properties{"traffic_level": 0.1}
	segs, err := Reduce(tileWith(t, LayerName, f), tile)
	if err != nil || len(segs) != 1 {
		t.Fatalf("%v %v", segs, err)
	}
	east := maptile.New(163, 395, 10).Bound().Max[0]
	l := segs[0].Line
	if end := l[len(l)-1][0]; math.Abs(end-east) > 1e-9 {
		t.Errorf("line ends at lon %v, tile edge %v", end, east)
	}
}

func TestReduceIgnoresOtherLayersAndJunk(t *testing.T) {
	f := geojson.NewFeature(orb.LineString{{0, 0}, {100, 100}})
	f.Properties = geojson.Properties{"traffic_level": 0.1}
	segs, err := Reduce(tileWith(t, "Something else", f), Tile{10, 163, 395})
	if err != nil || len(segs) != 0 {
		t.Errorf("other layer: %v %v", segs, err)
	}
	for _, junk := range [][]byte{[]byte("<html>502 Bad Gateway</html>"), {0xff, 0xff, 0xff, 0xff, 0xff}, {0x1f, 0x8b, 0x08, 0, 1, 2}} {
		if _, err := Reduce(junk, Tile{10, 163, 395}); err == nil {
			t.Errorf("junk %q reduced without an error", junk)
		}
	}
}

func TestCaptionRequestShape(t *testing.T) {
	var path, key string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, key = r.URL.Path, r.URL.Query().Get("key")
		w.Write([]byte(`{"formatVersion":"0.0.1","copyrightsCaption":"©TomTom"}`))
	}))
	defer srv.Close()
	got, err := (&Fetcher{BaseURL: srv.URL, Key: "s3cret"}).Caption(context.Background())
	if err != nil || got != "©TomTom" {
		t.Fatalf("%q %v", got, err)
	}
	if path != "/map/2/copyrights/caption.json" || key != "s3cret" {
		t.Errorf("request %s key=%s", path, key)
	}
}

func TestCaptionErrorsNeverCarryTheKey(t *testing.T) {
	const key = "TOPsecret-KEY-123"
	for name, h := range map[string]http.HandlerFunc{
		"500":   func(w http.ResponseWriter, r *http.Request) { http.Error(w, r.URL.String(), 500) },
		"junk":  func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("<html>" + r.URL.String())) },
		"empty": func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(`{"copyrightsCaption":""}`)) },
		"long": func(w http.ResponseWriter, r *http.Request) {
			w.Write([]byte(`{"copyrightsCaption":"` + strings.Repeat("x", 200) + `"}`))
		},
	} {
		srv := httptest.NewServer(h)
		_, err := (&Fetcher{BaseURL: srv.URL, Key: key}).Caption(context.Background())
		srv.Close()
		if err == nil {
			t.Errorf("%s: no error", name)
			continue
		}
		if strings.Contains(err.Error(), key) || strings.Contains(err.Error(), "key=") {
			t.Errorf("%s: %s", name, err)
		}
	}
}
