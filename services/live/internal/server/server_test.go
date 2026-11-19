package server

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

// flaky serves the recorded replay but can be told to return garbage.
type flaky struct {
	*feed.Replay
	mu  sync.Mutex
	bad map[feed.Kind]bool
}

func (f *flaky) Fetch(ctx context.Context, k feed.Kind) ([]byte, error) {
	f.mu.Lock()
	bad := f.bad[k]
	f.mu.Unlock()
	if bad {
		return []byte("<html>Service Unavailable</html>"), nil
	}
	return f.Replay.Fetch(ctx, k)
}

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) add(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

func setup(t *testing.T) (*Poller, *flaky, *clock, *httptest.Server) {
	t.Helper()
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/recorded", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	src := &flaky{Replay: rp, bad: map[feed.Kind]bool{}}
	b := sse.NewBroker(16)
	// Not a replay as far as labelling goes: this test checks live paths.
	p := NewPoller(Options{Schedule: s, Source: src, Now: rp.Now, Broker: b,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, []string{"http://localhost:4321"}))
	t.Cleanup(srv.Close)
	return p, src, wall, srv
}

func getJSON(t *testing.T, url string, v any) *http.Response {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if v != nil {
		if err := json.NewDecoder(resp.Body).Decode(v); err != nil {
			t.Fatal(err)
		}
	}
	return resp
}

func TestRejectedFeedKeepsLastGoodAndGoesStale(t *testing.T) {
	p, src, wall, srv := setup(t)
	ctx := context.Background()

	resp := getJSON(t, srv.URL+"/now/station/palo-alto", nil)
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Errorf("before the first poll: %d", resp.StatusCode)
	}

	p.Poll(ctx)
	var v merge.StationView
	getJSON(t, srv.URL+"/now/station/palo-alto", &v)
	if v.Stale || v.AsOf == nil || len(v.Departures) == 0 {
		t.Fatalf("after a good poll: stale %v asOf %v, %d departures", v.Stale, v.AsOf, len(v.Departures))
	}
	goodAsOf := *v.AsOf

	var h Health
	getJSON(t, srv.URL+"/healthz", &h)
	if h.Status != "ok" || h.Feeds["tripupdates"].Polls != 1 {
		t.Errorf("health = %+v", h)
	}

	// 511 starts returning HTML for trip updates.
	src.mu.Lock()
	src.bad[feed.TripUpdates] = true
	src.mu.Unlock()
	wall.add(60 * time.Second)
	p.Poll(ctx)

	getJSON(t, srv.URL+"/now/station/palo-alto", &v)
	if !v.Stale {
		t.Error("rejected feed: payload not stale")
	}
	if v.AsOf == nil || !v.AsOf.Equal(goodAsOf) {
		t.Errorf("rejected feed: asOf %v, want the last good %v", v.AsOf, goodAsOf)
	}
	getJSON(t, srv.URL+"/healthz", &h)
	tu := h.Feeds["tripupdates"]
	if h.Status != "degraded" || !tu.Stale || tu.Rejected != 1 || !strings.Contains(tu.LastError, "protobuf") {
		t.Errorf("health after rejection = %+v / %+v", h, tu)
	}
	if h.Feeds["vehiclepositions"].Stale {
		t.Error("a good feed was marked stale by another's rejection")
	}

	// 511 recovers.
	src.mu.Lock()
	src.bad[feed.TripUpdates] = false
	src.mu.Unlock()
	wall.add(60 * time.Second)
	p.Poll(ctx)
	getJSON(t, srv.URL+"/now/station/palo-alto", &v)
	if v.Stale || !v.AsOf.After(goodAsOf) {
		t.Errorf("after recovery: stale %v asOf %v", v.Stale, v.AsOf)
	}
}

func TestRoutes(t *testing.T) {
	p, _, _, srv := setup(t)
	p.Poll(context.Background())

	for path, code := range map[string]int{
		"/now/station/palo-alto": 200,
		"/now/trip/170":          200,
		"/now/vehicles":          200,
		"/now/alerts":            200,
		"/now/station/atlantis":  404,
		"/now/trip/9999":         404,
		"/sse/station/atlantis":  200, // a not-found event EventSource can read
		"/healthz":               200,
	} {
		resp := getJSON(t, srv.URL+path, nil)
		if resp.StatusCode != code {
			t.Errorf("%s = %d, want %d", path, resp.StatusCode, code)
		}
	}

	req, _ := http.NewRequest(http.MethodOptions, srv.URL+"/sse/station/palo-alto", nil)
	req.Header.Set("Origin", "http://localhost:4321")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 204 || resp.Header.Get("Access-Control-Allow-Origin") != "http://localhost:4321" ||
		!strings.Contains(resp.Header.Get("Access-Control-Allow-Headers"), "Last-Event-ID") {
		t.Errorf("preflight: %d %v", resp.StatusCode, resp.Header)
	}
	// Pages previews: a wildcard origin allows subdomains of it, and nothing else.
	for origin, ok := range map[string]bool{
		"https://caltrip.pages.dev":                    true,
		"https://1a2b3c4d.caltrip.pages.dev":           true,
		"https://thread-live-in-app.caltrip.pages.dev": true,
		"http://1a2b3c4d.caltrip.pages.dev":            false,
		"https://evilcaltrip.pages.dev":                false,
		"https://caltrip.pages.dev.evil.example":       false,
		"https://x.caltrip.pages.dev:8443":             false,
	} {
		if got := originAllowed([]string{"https://caltrip.pages.dev", "https://*.caltrip.pages.dev"}, origin); got != ok {
			t.Errorf("origin %s allowed = %v, want %v", origin, got, ok)
		}
	}

	// An unknown topic's stream says so in an event, and ends.
	sresp, err := http.Get(srv.URL + "/sse/trip/9999")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(sresp.Body)
	sresp.Body.Close()
	if !strings.HasPrefix(string(body), "event: not-found\ndata: ") || !strings.Contains(string(body), `"status":404`) {
		t.Errorf("/sse/trip/9999 = %q", body)
	}

	req.Header.Set("Origin", "https://elsewhere.example")
	req.Method = http.MethodGet
	req.URL.Path = "/healthz"
	resp, _ = http.DefaultClient.Do(req)
	resp.Body.Close()
	if resp.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Error("unlisted origin allowed")
	}
}

// The first paint and the stream line up: /now gives an id, the stream
// opened with it sends only what came after.
func TestNowThenStream(t *testing.T) {
	p, _, wall, srv := setup(t)
	ctx := context.Background()
	p.Poll(ctx)

	resp := getJSON(t, srv.URL+"/now/trip/170", nil)
	id := resp.Header.Get("X-Last-Event-ID")
	if id == "" {
		t.Fatal("no X-Last-Event-ID")
	}
	wall.add(60 * time.Second)
	p.Poll(ctx)

	req, _ := http.NewRequest("GET", srv.URL+"/sse/trip/170", nil)
	req.Header.Set("Last-Event-ID", id)
	sresp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer sresp.Body.Close()
	r := bufio.NewReader(sresp.Body)
	var typ, data string
	for typ == "" || data == "" || typ == sse.EventHeartbeat {
		if typ == sse.EventHeartbeat && data != "" {
			typ, data = "", ""
		}
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		if strings.HasPrefix(line, "event: ") {
			typ = strings.TrimSpace(line[7:])
		}
		if strings.HasPrefix(line, "data: ") {
			data = line[6:]
		}
	}
	if typ != merge.EventPatch && typ != merge.EventFreshness {
		t.Fatalf("first event after resume = %s, want a patch or freshness", typ)
	}
	var hdr merge.Header
	json.Unmarshal([]byte(data), &hdr)
	if hdr.AsOf == nil || hdr.Source != "511" {
		t.Errorf("event header = %+v", hdr)
	}
}

// The 511 client reports RateLimit-Remaining from inside Fetch, while Poll
// holds the poller's lock.
func TestPollWithHTTPSource(t *testing.T) {
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	dir := "../../testdata/recorded/20261024T054624Z/"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, err := os.ReadFile(dir + strings.TrimPrefix(r.URL.Path, "/") + ".pb")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("RateLimit-Remaining", "57")
		w.Write(b)
	}))
	defer upstream.Close()

	src := &feed.HTTP{BaseURL: upstream.URL, Keys: feed.NewKeyPool([]string{"test"}, 60)}
	b := sse.NewBroker(16)
	recordedAt := time.Unix(1792820784, 0)
	p := NewPoller(Options{Schedule: s, Source: src, Broker: b, Now: func() time.Time { return recordedAt.Add(5 * time.Second) },
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	src.RateLimitRemaining = p.SetRateLimitRemaining

	done := make(chan struct{})
	go func() { p.Poll(context.Background()); close(done) }()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("Poll deadlocked")
	}
	h := p.Health()
	if h.Status != "ok" || h.RateLimitRemaining == nil || *h.RateLimitRemaining != 57 || h.Source != "511" {
		t.Errorf("health = %+v", h)
	}
	if h.Keys != 1 || len(h.KeyBudget) != 1 || h.KeyBudget[0].Index != 0 || h.KeyBudget[0].UsedThisHour != 3 || h.KeyBudget[0].RemainingThisHour != 57 {
		t.Errorf("key budget = %+v (keys %d)", h.KeyBudget, h.Keys)
	}
}

// /healthz reports the key count and each key's masked hourly budget, and no
// key value appears anywhere in the response.
func TestHealthzReportsKeysWithoutLeakingThem(t *testing.T) {
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	dir := "../../testdata/recorded/20261024T054624Z/"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, err := os.ReadFile(dir + strings.TrimPrefix(r.URL.Path, "/") + ".pb")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Write(b)
	}))
	defer upstream.Close()

	keys := []string{"super-secret-alpha", "super-secret-bravo", "super-secret-charlie"}
	src := &feed.HTTP{BaseURL: upstream.URL, Keys: feed.NewKeyPool(keys, 60)}
	b := sse.NewBroker(16)
	recordedAt := time.Unix(1792820784, 0)
	p := NewPoller(Options{Schedule: s, Source: src, Broker: b, Now: func() time.Time { return recordedAt.Add(5 * time.Second) },
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil))
	t.Cleanup(srv.Close)
	p.Poll(context.Background()) // one poll = one request per feed, spread over the keys

	var raw json.RawMessage
	getJSON(t, srv.URL+"/healthz", &raw)
	for _, k := range keys {
		if strings.Contains(string(raw), k) {
			t.Fatalf("/healthz leaked a key value (%q):\n%s", k, raw)
		}
	}
	var h Health
	if err := json.Unmarshal(raw, &h); err != nil {
		t.Fatal(err)
	}
	if h.Keys != len(keys) || len(h.KeyBudget) != len(keys) {
		t.Fatalf("health keys = %d, budget lines %d, want %d", h.Keys, len(h.KeyBudget), len(keys))
	}
	total := 0
	for i, kb := range h.KeyBudget {
		if kb.Index != i {
			t.Errorf("budget line %d has index %d", i, kb.Index)
		}
		if kb.UsedThisHour+kb.RemainingThisHour != 60 {
			t.Errorf("key %d used %d + remaining %d != 60", i, kb.UsedThisHour, kb.RemainingThisHour)
		}
		total += kb.UsedThisHour
	}
	if total != len(feed.Kinds) { // one poll fetched each of the three feeds once
		t.Errorf("used across keys = %d, want %d", total, len(feed.Kinds))
	}
}

type blocking struct{ release chan struct{} }

func (b blocking) Fetch(ctx context.Context, k feed.Kind) ([]byte, error) {
	select {
	case <-b.release:
	case <-ctx.Done():
	}
	return nil, ctx.Err()
}

// /healthz answers while a poll is waiting on 511.
func TestHealthDuringSlowFetch(t *testing.T) {
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	src := blocking{release: make(chan struct{})}
	p := NewPoller(Options{Schedule: s, Source: src, Broker: sse.NewBroker(4),
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	polled := make(chan struct{})
	go func() { p.Poll(context.Background()); close(polled) }()
	time.Sleep(50 * time.Millisecond)

	done := make(chan Health, 1)
	go func() { done <- p.Health() }()
	select {
	case h := <-done:
		if h.Status != "degraded" {
			t.Errorf("status %s before any feed arrived", h.Status)
		}
	case <-time.After(time.Second):
		t.Fatal("Health blocked behind a fetch")
	}
	close(src.release)
	<-polled
}

// The map's stream: a snapshot of every placed train, then patches by train.
func TestVehiclesStream(t *testing.T) {
	p, _, wall, srv := setup(t)
	ctx := context.Background()
	p.Poll(ctx)

	var v merge.VehiclesView
	resp := getJSON(t, srv.URL+"/now/vehicles", &v)
	if len(v.Vehicles) == 0 || v.AsOf == nil || resp.Header.Get("X-Last-Event-ID") == "" {
		t.Fatalf("/now/vehicles = %d vehicles, asOf %v", len(v.Vehicles), v.AsOf)
	}
	sresp, err := http.Get(srv.URL + "/sse/vehicles")
	if err != nil {
		t.Fatal(err)
	}
	defer sresp.Body.Close()
	if ct := sresp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("content type %q", ct)
	}
	r := bufio.NewReader(sresp.Body)
	next := func() (typ, data string) {
		for typ == "" || data == "" || typ == sse.EventHeartbeat {
			if typ == sse.EventHeartbeat && data != "" {
				typ, data = "", ""
			}
			line, err := r.ReadString('\n')
			if err != nil {
				t.Fatal(err)
			}
			if strings.HasPrefix(line, "event: ") {
				typ = strings.TrimSpace(line[7:])
			}
			if strings.HasPrefix(line, "data: ") {
				data = line[6:]
			}
		}
		return typ, data
	}
	if typ, data := next(); typ != merge.EventSnapshot || !strings.Contains(data, `"vehicles":[{`) {
		t.Fatalf("first event = %s %s", typ, data)
	}
	wall.add(60 * time.Second)
	p.Poll(ctx)
	if typ, _ := next(); typ != merge.EventPatch && typ != merge.EventFreshness {
		t.Errorf("after the next poll = %s", typ)
	}
}

// The line's alerts: every alert, from what the poller already holds. The
// late-night recording has none, so the view is an empty list with the
// service-alerts feed's header; the stream starts with that snapshot.
func TestAlertsTopic(t *testing.T) {
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/recorded", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	src := &counting{n: map[feed.Kind]int{}, Replay: rp}
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: src, Now: rp.Now, Broker: b, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil))
	t.Cleanup(srv.Close)
	ctx := context.Background()

	if resp := getJSON(t, srv.URL+"/now/alerts", nil); resp.StatusCode != 503 {
		t.Errorf("/now/alerts before the first poll = %d, want 503", resp.StatusCode)
	}
	p.Poll(ctx)
	// One request per feed, as before the topic existed.
	for _, k := range feed.Kinds {
		if src.n[k] != 1 {
			t.Errorf("%s fetched %d times in one poll", k, src.n[k])
		}
	}
	var v merge.AlertsView
	resp := getJSON(t, srv.URL+"/now/alerts", &v)
	if resp.StatusCode != 200 || resp.Header.Get("X-Last-Event-ID") == "" {
		t.Fatalf("/now/alerts = %d, id %q", resp.StatusCode, resp.Header.Get("X-Last-Event-ID"))
	}
	if v.Alerts == nil || len(v.Alerts) != 0 || v.AsOf == nil || v.Stale || v.Source != "511" {
		t.Errorf("/now/alerts = %+v", v)
	}
	h := p.Health()
	if fa := h.Feeds[string(feed.ServiceAlerts)]; fa.AsOf == nil || !fa.AsOf.Equal(v.AsOf.UTC()) {
		t.Errorf("alerts asOf %v, health says %v", v.AsOf, fa.AsOf)
	}

	sresp, err := http.Get(srv.URL + "/sse/alerts")
	if err != nil {
		t.Fatal(err)
	}
	defer sresp.Body.Close()
	if ct := sresp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("content type %q", ct)
	}
	r := bufio.NewReader(sresp.Body)
	var typ, data, id string
	for typ == "" || data == "" || typ == sse.EventHeartbeat {
		if typ == sse.EventHeartbeat && data != "" {
			typ, data = "", ""
		}
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		switch {
		case strings.HasPrefix(line, "event: "):
			typ = strings.TrimSpace(line[7:])
		case strings.HasPrefix(line, "data: "):
			data = line[6:]
		case strings.HasPrefix(line, "id: "):
			id = strings.TrimSpace(line[4:])
		}
	}
	if typ != merge.EventSnapshot || id == "" || !strings.Contains(data, `"alerts":[]`) {
		t.Errorf("first event = %s (id %q) %s", typ, id, data)
	}
}
