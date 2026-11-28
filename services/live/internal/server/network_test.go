package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/netdata"
	"github.com/pronei/caltrip/services/live/internal/netview"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

const generated = "../../../../packages/data/generated/"

func loadSchedule(t *testing.T) *schedule.Schedule {
	t.Helper()
	s, err := schedule.Load(generated + "caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func networkBuilder(t *testing.T) *netview.Builder {
	t.Helper()
	n, err := netdata.Load(generated + "network.json")
	if err != nil {
		t.Fatal(err)
	}
	tt, err := netdata.LoadTimetables(generated + "network-timetables.json")
	if err != nil {
		t.Fatal(err)
	}
	return netview.NewBuilder(n, tt)
}

// setupNetwork replays dir with the network views on, as a replay.
func setupNetwork(t *testing.T, dir string, every Intervals) (*Poller, *flaky, *httptest.Server) {
	t.Helper()
	s := loadSchedule(t)
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay(dir, wall.now)
	if err != nil {
		t.Fatal(err)
	}
	src := &flaky{Replay: rp, bad: map[feed.Kind]bool{}}
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: src, Now: rp.Now, Broker: b, Replay: true, Every: every,
		Network: networkBuilder(t), Positions: netview.DefaultPositions,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	t.Cleanup(srv.Close)
	return p, src, srv
}

func rowOf(v netview.NetworkView, system string) netview.SystemStatus {
	for _, s := range v.Systems {
		if s.System == system {
			return s
		}
	}
	return netview.SystemStatus{}
}

func TestNetworkTopicPublished(t *testing.T) {
	const dir = "../../testdata/bay"
	p, _, srv := setupNetwork(t, dir, Same(15*time.Second))
	p.Poll(context.Background())
	var v netview.NetworkView
	if resp := getJSON(t, srv.URL+"/now/network", &v); resp.StatusCode != 200 {
		t.Fatalf("/now/network = %d", resp.StatusCode)
	}
	systems := map[string]int{}
	for _, c := range v.Vehicles {
		systems[c.System]++
		if c.Provenance != merge.FromIllustrative {
			t.Errorf("%s: provenance %q in a replay", c.ID, c.Provenance)
		}
	}
	// Recorded Friday 2026-11-27, 2:14 PM, by day: ferries sail. Caltrain ran its holiday-modified timetable that
	// day, and the merge places none of its 7 reported trains (#208), so Caltrain is pinned by
	// internal/netview's tests, which build their feeds in code; here its row is published.
	for _, sys := range []string{"bart", "vta", "muni", "ferry"} {
		if systems[sys] == 0 {
			t.Errorf("no %s vehicles: %v", sys, systems)
		}
	}
	if s := rowOf(v, "caltrain"); s.System != "caltrain" {
		t.Errorf("no caltrain row: %+v", v.Systems)
	}
	// Millbrae lists BART, its one connecting system, and the row is fresh (internal/netview pins the departures
	// themselves with feeds built in code).
	var c netview.ConnectionsView
	getJSON(t, srv.URL+"/now/connections/millbrae", &c)
	if len(c.Systems) != 1 || c.Systems[0].System != "bart" || c.Systems[0].Stale || c.Systems[0].Note != "" {
		t.Errorf("millbrae connections %+v", c)
	}
	var sj netview.ConnectionsView
	getJSON(t, srv.URL+"/now/connections/san-jose-diridon", &sj)
	if len(sj.Systems) != 2 || sj.Systems[0].System != "vta" || sj.Systems[1].System != "rail" {
		t.Errorf("san-jose-diridon connections %+v", sj)
	}
}

func TestConnectionsRoute(t *testing.T) {
	p, _, srv := setupNetwork(t, "../../testdata/evening", Same(15*time.Second))
	p.Poll(context.Background())
	var c netview.ConnectionsView
	if resp := getJSON(t, srv.URL+"/now/connections/millbrae", &c); resp.StatusCode != 200 {
		t.Fatalf("/now/connections/millbrae = %d", resp.StatusCode)
	}
	if c.Station != "millbrae" || len(c.Systems) != 1 || c.Systems[0].System != "bart" || c.Systems[0].Station != "bart:millbrae-bart" {
		t.Errorf("millbrae %+v", c)
	}
	// No BART feed in this recording: no rows, and the row says so.
	if s := c.Systems[0]; !s.Stale || len(s.Departures) != 0 || s.Note != netview.NoLiveTimes {
		t.Errorf("bart at millbrae %+v", s)
	}
	// Stanford (game days only) is in the schedule but not the network file: it connects to nothing, and says so.
	var st netview.ConnectionsView
	if resp := getJSON(t, srv.URL+"/now/connections/stanford", &st); resp.StatusCode != 200 || st.Station != "stanford" || st.Systems == nil || len(st.Systems) != 0 {
		t.Errorf("/now/connections/stanford = %d %+v", resp.StatusCode, st)
	}
	for path, code := range map[string]int{
		"/now/connections/nowhere": 404,
		"/now/network":             200,
		"/sse/connections/nowhere": 200, // a not-found event
	} {
		if resp := getJSON(t, srv.URL+path, nil); resp.StatusCode != code {
			t.Errorf("%s = %d, want %d", path, resp.StatusCode, code)
		}
	}
}

func TestRegionalOffSaysSo(t *testing.T) {
	every := Same(15 * time.Second)
	every[feed.RegionalTripUpdates], every[feed.RegionalVehiclePositions] = 0, 0
	p, src, srv := setupNetwork(t, "../../testdata/evening", every)
	counted := &counting{n: map[feed.Kind]int{}, Replay: src.Replay}
	p.source = counted
	p.Poll(context.Background())
	if counted.n[feed.RegionalTripUpdates]+counted.n[feed.RegionalVehiclePositions] != 0 {
		t.Errorf("a switched-off feed was fetched: %v", counted.n)
	}
	var v netview.NetworkView
	getJSON(t, srv.URL+"/now/network", &v)
	if s := rowOf(v, "vta"); !s.Stale || s.Note != "No live data right now" || s.Vehicles != 0 {
		t.Errorf("vta row %+v", s)
	}
	if s := rowOf(v, "caltrain"); s.Vehicles == 0 {
		t.Errorf("caltrain row %+v", s)
	}
	h := p.Health()
	if f := h.Feeds[string(feed.RegionalTripUpdates)]; !f.Off || f.EverySeconds != 0 {
		t.Errorf("health for a switched-off feed: %+v", f)
	}
}

func TestRejectedRegionalKeepsCaltrain(t *testing.T) {
	p, src, srv := setupNetwork(t, "../../testdata/evening", Same(15*time.Second))
	for _, k := range feed.NetworkKinds {
		src.bad[k] = true
	}
	p.Poll(context.Background())
	for _, path := range []string{"/now/station/palo-alto", "/now/vehicles", "/now/alerts", "/now/network", "/now/connections/millbrae"} {
		if resp := getJSON(t, srv.URL+path, nil); resp.StatusCode != 200 {
			t.Errorf("%s = %d", path, resp.StatusCode)
		}
	}
	var sv merge.StationView
	getJSON(t, srv.URL+"/now/station/palo-alto", &sv)
	if sv.Stale || len(sv.Departures) == 0 {
		t.Errorf("palo-alto with the regional feed rejected: stale %v, %d departures", sv.Stale, len(sv.Departures))
	}
	h := p.Health()
	if f := h.Feeds[string(feed.RegionalTripUpdates)]; f.Rejected != 1 || f.LastError == "" {
		t.Errorf("regional health %+v", f)
	}
}

func TestNoNetworkFile(t *testing.T) {
	p, _, _, srv := setup(t)
	p.Poll(context.Background())
	for path, code := range map[string]int{"/now/network": 404, "/now/connections/millbrae": 404, "/now/vehicles": 200} {
		resp, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != code {
			t.Errorf("%s = %d, want %d", path, resp.StatusCode, code)
		}
		if code == 404 && !strings.Contains(string(body), "network data not loaded") {
			t.Errorf("%s: %s", path, body)
		}
	}
	h := p.Health()
	if _, ok := h.Feeds[string(feed.RegionalTripUpdates)]; ok {
		t.Error("without the network file the regional feeds are polled")
	}
	if h.RequestsPerHour != 152 {
		t.Errorf("without the network file: %v requests an hour, want Caltrain's 152", h.RequestsPerHour)
	}
}

// upstream511 serves the late-night recording for every 511 path.
func upstream511(t *testing.T) *httptest.Server {
	dir := "../../testdata/recorded/20261024T054624Z/"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, err := os.ReadFile(dir + strings.TrimPrefix(r.URL.Path, "/") + ".pb")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Write(b)
	}))
	t.Cleanup(srv.Close)
	return srv
}

// #154: when a key retires the intervals are fitted to the keys left.
func TestRefitWhenAKeyRetires(t *testing.T) {
	pool := feed.NewKeyPool([]string{"k1", "k2", "k3", "k4", "k5"}, 60)
	src := &feed.HTTP{BaseURL: upstream511(t).URL, Keys: pool}
	p := NewPoller(Options{Schedule: loadSchedule(t), Source: src, Broker: sse.NewBroker(4), Every: DefaultIntervals(), Quota: Quota(5, 60),
		Network: networkBuilder(t), Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	pool.OnChange = func(usable int) { p.Refit(Quota(usable, 60)) }
	if h := p.Health(); h.RequestsPerHour != 236 {
		t.Fatalf("five keys: %v an hour", h.RequestsPerHour)
	}
	for i := 0; i < feed.DefaultRetireAfter; i++ {
		pool.Report("k3", 401)
	}
	h := p.Health()
	if h.RequestsPerHour > 216 || h.RequestsPerHour < 200 {
		t.Errorf("four keys: %v an hour, want at most 216", h.RequestsPerHour)
	}
	if h.Feeds[string(feed.TripUpdates)].EverySeconds != 45 {
		t.Errorf("Caltrain's pace changed: %+v", h.Feeds[string(feed.TripUpdates)])
	}
}

func TestHealthDownWithNoKeys(t *testing.T) {
	pool := feed.NewKeyPool([]string{"k1", "k2"}, 60)
	src := &feed.HTTP{BaseURL: upstream511(t).URL, Keys: pool}
	s := loadSchedule(t)
	b := sse.NewBroker(4)
	p := NewPoller(Options{Schedule: s, Source: src, Broker: b, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	t.Cleanup(srv.Close)
	for _, k := range []string{"k1", "k2"} {
		for i := 0; i < feed.DefaultRetireAfter; i++ {
			pool.Report(k, 403)
		}
	}
	var h Health
	if resp := getJSON(t, srv.URL+"/healthz", &h); resp.StatusCode != 503 || h.Status != "down" {
		t.Errorf("every key retired: %d %q", resp.StatusCode, h.Status)
	}

	// A replay has no keys and is never down.
	rp, _, _, rsrv := setup(t)
	rp.Poll(context.Background())
	if resp := getJSON(t, rsrv.URL+"/healthz", &h); resp.StatusCode != 200 {
		t.Errorf("replay /healthz = %d", resp.StatusCode)
	}
}

// #159: one RateLimit-Remaining can't describe several keys; keyBudget has each.
func TestHealthHasNoRateLimitRemaining(t *testing.T) {
	src := &feed.HTTP{BaseURL: upstream511(t).URL, Keys: feed.NewKeyPool([]string{"k1"}, 60)}
	s := loadSchedule(t)
	b := sse.NewBroker(4)
	p := NewPoller(Options{Schedule: s, Source: src, Broker: b, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	t.Cleanup(srv.Close)
	p.Poll(context.Background())
	var raw json.RawMessage
	getJSON(t, srv.URL+"/healthz", &raw)
	if strings.Contains(string(raw), "rateLimit") || !strings.Contains(string(raw), "keyBudget") {
		t.Errorf("/healthz = %s", raw)
	}
}

// #161: with one key Caltrain's positions come every 169 s and the regional feeds are off; the view says so.
func TestNetworkSaysTheFittedInterval(t *testing.T) {
	src := &feed.HTTP{BaseURL: upstream511(t).URL, Keys: feed.NewKeyPool([]string{"k1"}, 60)}
	s := loadSchedule(t)
	b := sse.NewBroker(4)
	p := NewPoller(Options{Schedule: s, Source: src, Broker: b, Every: DefaultIntervals(), Quota: Quota(1, 60),
		Network: networkBuilder(t), Positions: netview.DefaultPositions, Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
		Now: func() time.Time { return time.Unix(1792820784, 0).Add(5 * time.Second) }})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	t.Cleanup(srv.Close)
	p.Poll(context.Background())
	var v netview.NetworkView
	getJSON(t, srv.URL+"/now/network", &v)
	if v.EverySeconds != 169 {
		t.Errorf("everySeconds %v, want 169", v.EverySeconds)
	}
	if r := rowOf(v, "vta"); r.EverySeconds != 0 || !r.Stale {
		t.Errorf("vta row %+v", r)
	}
	if r := rowOf(v, "bart"); r.EverySeconds != 30 {
		t.Errorf("bart row %+v", r)
	}
}

// A re-fit that changes nothing (a key rests and returns while the budget still fits) doesn't restart Run's tickers,
// which would put every feed back to the start of its interval.
func TestRefitWithoutChangeKeepsTheTickers(t *testing.T) {
	p := NewPoller(Options{Schedule: loadSchedule(t), Source: &feed.HTTP{Keys: feed.NewKeyPool([]string{"k"}, 60)}, Broker: sse.NewBroker(4),
		Every: DefaultIntervals(), Quota: Quota(5, 60), Network: networkBuilder(t), Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	p.Refit(Quota(5, 60))
	p.Refit(300) // still fits: nothing changes
	if n := len(p.refit); n != 0 {
		t.Errorf("unchanged intervals signalled a restart (%d)", n)
	}
	p.Refit(Quota(4, 60))
	if n := len(p.refit); n != 1 {
		t.Errorf("changed intervals: %d restarts pending, want 1", n)
	}
}
