// Package traffic fetches TomTom's vector flow tiles for the Bay, keeps the
// motorways and major roads running slower than free flow, and serves the
// result as one small GeoJSON file. The key stays here: no rider's browser
// talks to TomTom.
package traffic

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/paulmach/orb"
	"github.com/paulmach/orb/encoding/mvt"
	"github.com/paulmach/orb/maptile"
)

// BBox is the freeways round the Bay (lon, lat): narrower than the map's box,
// which is mostly ocean to the west.
var BBox = [4]float64{-122.75, 37.0, -121.5, 38.2}

// Zoom is the one zoom the tiles are fetched at.
const Zoom = 10

// LayerName is the vector layer TomTom's flow tiles carry.
const LayerName = "Traffic flow"

const defaultBaseURL = "https://api.tomtom.com"

// maxTile bounds one tile's body; a z10 flow tile of three road types is tens of KB.
const maxTile = 4 << 20

type Tile struct{ Z, X, Y int }

func (t Tile) String() string { return fmt.Sprintf("%d/%d/%d", t.Z, t.X, t.Y) }

// Tiles lists the tiles covering bbox at zoom, row by row, west to east.
func Tiles(bbox [4]float64, zoom int) []Tile {
	z := maptile.Zoom(zoom)
	nw := maptile.At(orb.Point{bbox[0], bbox[3]}, z)
	se := maptile.At(orb.Point{bbox[2], bbox[1]}, z)
	var out []Tile
	for y := nw.Y; y <= se.Y; y++ {
		for x := nw.X; x <= se.X; x++ {
			out = append(out, Tile{Z: zoom, X: int(x), Y: int(y)})
		}
	}
	return out
}

// Step is how slow a stretch is: 1 slower than usual, 2 much slower, 3
// crawling, 4 closed.
type Step int

// StepOf maps a relative traffic level (share of free-flow speed, 0 to 1) to a
// step. False: not slow enough to draw (75% of free flow or better).
func StepOf(level float64, closed bool) (Step, bool) {
	switch {
	case closed:
		return 4, true
	case level < 0.25:
		return 3, true
	case level < 0.5:
		return 2, true
	case level < 0.75:
		return 1, true
	}
	return 0, false
}

// ErrRefused is TomTom saying no (403 or 429): the key is wrong for this API,
// or the allowance or rate is spent. The caller backs off.
var ErrRefused = errors.New("tomtom refused the request")

type Fetcher struct {
	BaseURL string // default https://api.tomtom.com
	Key     string
	Client  *http.Client
}

// Fetch returns one tile's bytes, ungzipped. Any error it returns has no
// query string (and so no key) in it.
func (f *Fetcher) Fetch(ctx context.Context, t Tile) ([]byte, error) {
	b, err := f.fetch(ctx, t)
	if err != nil {
		return nil, f.scrub(fmt.Errorf("tomtom tile %s: %w", t, err))
	}
	return b, nil
}

func (f *Fetcher) fetch(ctx context.Context, t Tile) ([]byte, error) {
	q := url.Values{
		"roadTypes": {"[0,1,2]"},
		"tags":      {"[road_type,traffic_level,road_closure]"},
		"margin":    {"0"},
	}
	return f.get(ctx, fmt.Sprintf("/traffic/map/4/tile/flow/relative/%d/%d/%d.pbf", t.Z, t.X, t.Y), q, maxTile)
}

// Caption is TomTom's copyright caption (Map Display API, copyrights caption v2), which its terms (17.3) ask to be
// shown as the credit. Any error it returns has no query string in it.
func (f *Fetcher) Caption(ctx context.Context) (string, error) {
	b, err := f.get(ctx, "/map/2/copyrights/caption.json", url.Values{}, 64<<10)
	if err != nil {
		return "", f.scrub(fmt.Errorf("tomtom caption: %w", err))
	}
	var v struct {
		Caption string `json:"copyrightsCaption"`
	}
	if err := json.Unmarshal(b, &v); err != nil {
		return "", errors.New("tomtom caption: not JSON")
	}
	c := strings.TrimSpace(v.Caption)
	if c == "" || len(c) > 80 {
		return "", fmt.Errorf("tomtom caption: %d bytes, not a caption", len(c))
	}
	return c, nil
}

// get asks TomTom for path with q and the key, reading at most limit bytes (ungzipped).
func (f *Fetcher) get(ctx context.Context, path string, q url.Values, limit int) ([]byte, error) {
	base := strings.TrimRight(f.BaseURL, "/")
	if base == "" {
		base = defaultBaseURL
	}
	q.Set("key", f.Key)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+path+"?"+q.Encode(), nil)
	if err != nil {
		return nil, errors.New("build request")
	}
	// Set by hand, so Go doesn't decompress for us: done below.
	req.Header.Set("Accept-Encoding", "gzip")
	c := f.Client
	if c == nil {
		c = &http.Client{Timeout: 20 * time.Second}
	}
	resp, err := c.Do(req)
	if err != nil {
		// *url.Error embeds the request URL, which carries the key.
		var ue *url.Error
		if errors.As(err, &ue) {
			err = ue.Err
		}
		return nil, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests:
		io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, fmt.Errorf("%w: HTTP %d", ErrRefused, resp.StatusCode)
	case resp.StatusCode != http.StatusOK:
		// The body is not read into the error: an echo of the request would carry the key.
		io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var r io.Reader = resp.Body
	if strings.EqualFold(resp.Header.Get("Content-Encoding"), "gzip") {
		gz, err := gzip.NewReader(resp.Body)
		if err != nil {
			return nil, fmt.Errorf("gzip: %w", err)
		}
		defer gz.Close()
		r = gz
	}
	b, err := io.ReadAll(io.LimitReader(r, int64(limit)+1))
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	if len(b) > limit {
		return nil, fmt.Errorf("over %d bytes", limit)
	}
	return b, nil
}

// scrub is the last guard: whatever an error says, it never says the key or a
// query string.
func (f *Fetcher) scrub(err error) error {
	s := err.Error()
	if f.Key != "" {
		s = strings.ReplaceAll(s, f.Key, "[key]")
	}
	if i := strings.IndexByte(s, '?'); i >= 0 {
		s = s[:i] + "[query removed]"
	}
	if s == err.Error() {
		return err
	}
	return scrubbed{msg: s, err: err}
}

// scrubbed keeps errors.Is working (ErrRefused, context errors) under a safe message.
type scrubbed struct {
	msg string
	err error
}

func (s scrubbed) Error() string { return s.msg }
func (s scrubbed) Is(target error) bool {
	return errors.Is(s.err, target)
}

// Segment is one slow stretch of road in WGS84 (lon, lat).
type Segment struct {
	Step Step
	Line [][2]float64
}

// Reduce decodes one tile and returns its slow roads in WGS84, clipped to the
// tile's own bounds (so a road across a tile edge is drawn once).
func Reduce(b []byte, t Tile) ([]Segment, error) {
	layers, err := mvt.Unmarshal(b)
	if err != nil {
		return nil, fmt.Errorf("tile %s: %w", t, err)
	}
	var out []Segment
	for _, l := range layers {
		if l.Name != LayerName {
			continue
		}
		extent := float64(l.Extent)
		if extent == 0 {
			extent = mvt.DefaultExtent
		}
		l.Clip(orb.Bound{Min: orb.Point{0, 0}, Max: orb.Point{extent, extent}})
		for _, f := range l.Features {
			closed, _ := f.Properties["road_closure"].(bool)
			level, ok := number(f.Properties["traffic_level"])
			if !ok && !closed {
				continue
			}
			step, slow := StepOf(level, closed)
			if !slow {
				continue
			}
			for _, ls := range lines(f.Geometry) {
				if len(ls) < 2 {
					continue
				}
				line := make([][2]float64, len(ls))
				for i, p := range ls {
					line[i] = toWGS84(t, extent, p)
				}
				out = append(out, Segment{Step: step, Line: line})
			}
		}
	}
	return out, nil
}

// toWGS84 projects a point in tile units to lon, lat. Unlike orb's
// ProjectToWGS84 it doesn't move points to a unit's centre, so a tile's edge
// lands exactly on the edge.
func toWGS84(t Tile, extent float64, p orb.Point) [2]float64 {
	n := math.Exp2(float64(t.Z))
	x := (float64(t.X) + p[0]/extent) / n
	y := (float64(t.Y) + p[1]/extent) / n
	lon := x*360 - 180
	lat := math.Atan(math.Sinh(math.Pi*(1-2*y))) * 180 / math.Pi
	return [2]float64{lon, lat}
}

func number(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, !math.IsNaN(n)
	case float32:
		return float64(n), true
	case int64:
		return float64(n), true
	case uint64:
		return float64(n), true
	case int:
		return float64(n), true
	}
	return 0, false
}

func lines(g orb.Geometry) []orb.LineString {
	switch g := g.(type) {
	case orb.LineString:
		return []orb.LineString{g}
	case orb.MultiLineString:
		return g
	}
	return nil
}
