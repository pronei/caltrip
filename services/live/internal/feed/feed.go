// Package feed fetches and decodes the GTFS-Realtime feeds the service reads
// (Caltrain's three from 511, 511's regional trip updates and positions for
// every other system, and BART's own keyless trip updates) and validates each
// one before anything may use it.
package feed

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

type Kind string

const (
	TripUpdates      Kind = "tripupdates"
	VehiclePositions Kind = "vehiclepositions"
	ServiceAlerts    Kind = "servicealerts"
)

// Kinds are Caltrain's three feeds, which the merge reads.
var Kinds = []Kind{TripUpdates, VehiclePositions, ServiceAlerts}

const (
	// RegionalTripUpdates and RegionalVehiclePositions are 511's feeds for
	// agency RG: every operator in one response.
	RegionalTripUpdates      Kind = "regional-tripupdates"
	RegionalVehiclePositions Kind = "regional-vehiclepositions"
	// BARTTripUpdates is BART's own stop-time feed. It needs no key.
	BARTTripUpdates Kind = "bart-tripupdates"
)

// NetworkKinds are the feeds the network and connections views read.
var NetworkKinds = []Kind{RegionalTripUpdates, RegionalVehiclePositions, BARTTripUpdates}

// Costs511 is whether a poll of k spends one of 511's requests.
func (k Kind) Costs511() bool { return k != BARTTripUpdates }

// The largest response read, by kind. A larger one is refused: unread when it
// says its length, else as soon as it passes the limit. Decoding costs about
// 12.5 times the body (BenchmarkRegionalDecode), so these keep one decode well
// inside the 256 MB Machine: Caltrain's and BART's feeds are tens of KB, the
// regional ones about 550 KB (docs/handoff/live-systems-measurement.md).
const (
	MaxBody         = 4 << 20 // Caltrain's feeds and BART's
	MaxRegionalBody = 6 << 20 // 511's regional feeds: over 10 times the largest measured
)

// MaxBody is the largest response of kind k that is read.
func (k Kind) MaxBody() int {
	if k == RegionalTripUpdates || k == RegionalVehiclePositions {
		return MaxRegionalBody
	}
	return MaxBody
}

// ErrNoSource is a fetch of a feed nothing serves (a replay without that
// recording, BART switched off).
var ErrNoSource = errors.New("no source for this feed")

// path511 is the 511 path and agency for kind k.
func path511(k Kind) (path, agency string, ok bool) {
	switch k {
	case TripUpdates, VehiclePositions, ServiceAlerts:
		return string(k), "", true
	case RegionalTripUpdates:
		return string(TripUpdates), "RG", true
	case RegionalVehiclePositions:
		return string(VehiclePositions), "RG", true
	}
	return "", "", false
}

// readBody reads at most limit bytes. length is the declared Content-Length,
// or -1.
func readBody(r io.Reader, length int64, limit int) ([]byte, error) {
	if length > int64(limit) {
		return nil, fmt.Errorf("response of %d bytes is over the %d limit", length, limit)
	}
	b, err := io.ReadAll(io.LimitReader(r, int64(limit)+1))
	if err != nil {
		return nil, err
	}
	if len(b) > limit {
		return nil, fmt.Errorf("response is over the %d-byte limit", limit)
	}
	return b, nil
}

// Open fetches a feed that needs no key (BART's own).
type Open struct {
	URL    string
	Client *http.Client
}

func (o *Open) Fetch(ctx context.Context, k Kind) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, o.URL, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: build request", k)
	}
	req.Header.Set("Accept", "application/x-google-protobuf")
	c := o.Client
	if c == nil {
		c = &http.Client{Timeout: 20 * time.Second}
	}
	resp, err := c.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, fmt.Errorf("%s: HTTP %d", k, resp.StatusCode)
	}
	b, err := readBody(resp.Body, resp.ContentLength, k.MaxBody())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	return b, nil
}

// Mux sends each kind to its own source; a kind with none is ErrNoSource.
type Mux map[Kind]Source

func (m Mux) Fetch(ctx context.Context, k Kind) ([]byte, error) {
	s, ok := m[k]
	if !ok || s == nil {
		return nil, fmt.Errorf("%s: %w", k, ErrNoSource)
	}
	return s.Fetch(ctx, k)
}

// KeyStats is the 511 source's, so /healthz still finds it behind a Mux.
func (m Mux) KeyStats() []KeyStat {
	for _, s := range m {
		if ks, ok := s.(interface{ KeyStats() []KeyStat }); ok {
			return ks.KeyStats()
		}
	}
	return nil
}

// Keep drops, in place, every entity whose route isn't wanted, and reports
// how many it kept and dropped. An entity's route is its trip update's or its
// position's trip's.
func Keep(m *gtfs.FeedMessage, wanted func(routeID string) bool) (kept, dropped int) {
	out := m.Entity[:0]
	for _, e := range m.Entity {
		route := e.GetTripUpdate().GetTrip().GetRouteId()
		if e.Vehicle != nil {
			route = e.GetVehicle().GetTrip().GetRouteId()
		}
		if wanted(route) {
			out = append(out, e)
		} else {
			dropped++
		}
	}
	clear(m.Entity[len(out):]) // let the dropped entities go
	m.Entity = out
	return len(out), dropped
}

// Source returns the raw protobuf bytes of one feed.
type Source interface {
	Fetch(ctx context.Context, k Kind) ([]byte, error)
}

// HTTP fetches from the 511 Open Data API. It polls through a KeyPool of one or
// more authorized keys in plain round-robin, each kept within its own hourly
// limit; with a single key it behaves exactly as before.
type HTTP struct {
	BaseURL string // default https://api.511.org/transit
	Keys    *KeyPool
	Agency  string // Caltrain's feeds; default CT. The regional kinds always ask for RG.
	Client  *http.Client
}

func (h *HTTP) Fetch(ctx context.Context, k Kind) ([]byte, error) {
	// Round-robin to the next key with budget this hour. Everything else about
	// the request is identical across keys: nothing here varies per key but the
	// api_key value, so 511 can plainly correlate the keys.
	path, agency, ok := path511(k)
	if !ok {
		return nil, fmt.Errorf("%s: not a 511 feed", k)
	}
	key, err := h.Keys.Next()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	base := h.BaseURL
	if base == "" {
		base = "https://api.511.org/transit"
	}
	if agency == "" {
		agency = h.Agency
	}
	if agency == "" {
		agency = "CT"
	}
	q := url.Values{"api_key": {key}, "agency": {agency}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/"+path+"?"+q.Encode(), nil)
	if err != nil {
		return nil, fmt.Errorf("%s: build request", k)
	}
	req.Header.Set("Accept", "application/x-google-protobuf")
	c := h.Client
	if c == nil {
		c = &http.Client{Timeout: 20 * time.Second}
	}
	resp, err := c.Do(req)
	if err != nil {
		// *url.Error embeds the request URL, which carries the API key.
		var ue *url.Error
		if errors.As(err, &ue) {
			err = ue.Err
		}
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	defer resp.Body.Close()
	h.Keys.Report(key, resp.StatusCode)
	if resp.StatusCode != http.StatusOK {
		io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, fmt.Errorf("%s: HTTP %d", k, resp.StatusCode)
	}
	b, err := readBody(resp.Body, resp.ContentLength, k.MaxBody())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	return b, nil
}

// KeyStats exposes the pool's masked per-key hourly usage for /healthz. It
// never returns key values.
func (h *HTTP) KeyStats() []KeyStat { return h.Keys.Stats() }

// Decode parses a GTFS-RT FeedMessage. Anything that is not one (an HTML or
// JSON error body, a truncated read) fails here and the feed is rejected.
func Decode(b []byte) (*gtfs.FeedMessage, error) {
	if len(b) == 0 {
		return nil, errors.New("empty body")
	}
	var m gtfs.FeedMessage
	if err := proto.Unmarshal(b, &m); err != nil {
		return nil, fmt.Errorf("protobuf: %w", err)
	}
	if m.GetHeader() == nil {
		return nil, errors.New("missing header")
	}
	return &m, nil
}
