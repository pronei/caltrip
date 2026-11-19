// Package feed fetches and decodes the three 511 GTFS-Realtime feeds for
// Caltrain and validates each one before the merge step may use it.
package feed

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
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

var Kinds = []Kind{TripUpdates, VehiclePositions, ServiceAlerts}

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
	Agency  string // default CT
	Client  *http.Client

	// RateLimitRemaining, if set, receives each RateLimit-Remaining header 511 sends.
	RateLimitRemaining func(int)
}

func (h *HTTP) Fetch(ctx context.Context, k Kind) ([]byte, error) {
	// Round-robin to the next key with budget this hour. Everything else about
	// the request is identical across keys: nothing here varies per key but the
	// api_key value, so 511 can plainly correlate the keys.
	key, err := h.Keys.Next()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", k, err)
	}
	base := h.BaseURL
	if base == "" {
		base = "https://api.511.org/transit"
	}
	agency := h.Agency
	if agency == "" {
		agency = "CT"
	}
	q := url.Values{"api_key": {key}, "agency": {agency}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/"+string(k)+"?"+q.Encode(), nil)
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
	if n, err := strconv.Atoi(resp.Header.Get("RateLimit-Remaining")); err == nil && h.RateLimitRemaining != nil {
		h.RateLimitRemaining(n)
	}
	if resp.StatusCode != http.StatusOK {
		io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, fmt.Errorf("%s: HTTP %d", k, resp.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, 16<<20))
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
