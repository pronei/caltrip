package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

// The defaults spend the budget of several authorized keys: each feed's polls
// spread evenly across the N keys, so each key's rate is total/N. With the
// default PER_KEY_PER_HOUR=60, N keys give N×60; the defaults fit ~0.9 of that
// from N=3 up and keep every key comfortably under its own 60/hr.
func TestDefaultIntervalsFitThePerKeyBudget(t *testing.T) {
	iv := DefaultIntervals()
	// 80 (45 s) + 60 (60 s) + 12 (5 min) = 152 an hour.
	if got := iv.RequestsPerHour(); got != 152 {
		t.Errorf("default intervals cost %v requests an hour, want 152", got)
	}
	const perKey = 60
	for _, n := range []int{3, 4, 5} {
		budget := float64(n * perKey)
		if total := iv.RequestsPerHour(); total > 0.9*budget {
			t.Errorf("with %d keys, %v requests an hour exceeds 0.9×budget (%v)", n, total, 0.9*budget)
		}
		if perKeyRate := iv.RequestsPerHour() / float64(n); perKeyRate >= perKey {
			t.Errorf("with %d keys, each key does %.1f an hour, not under %d", n, perKeyRate, perKey)
		}
	}
	// A single key: QUOTA_PER_HOUR defaults to 60, and FitQuota stretches the
	// aggressive defaults back down to fit one key's limit, as before.
	if fitted, widened := iv.FitQuota(perKey); !widened || fitted.RequestsPerHour() > perKey {
		t.Errorf("one key: fitted %v costs %v an hour, want ≤ %d", fitted, fitted.RequestsPerHour(), perKey)
	}
	// Positions ~60 s, trip updates ~45 s, and trip updates most often, alerts least.
	if iv[feed.VehiclePositions] != 60*time.Second || iv[feed.TripUpdates] != 45*time.Second {
		t.Errorf("want positions 60s and trip updates 45s: %v", iv)
	}
	if iv[feed.TripUpdates] >= iv[feed.VehiclePositions] || iv[feed.VehiclePositions] >= iv[feed.ServiceAlerts] {
		t.Errorf("trip updates should be polled most often, alerts least: %v", iv)
	}
}

func TestFitQuotaStretchesEveryFeed(t *testing.T) {
	// The old single interval: three feeds every 60 s is 180 an hour.
	fitted, widened := Same(time.Minute).FitQuota(60)
	if !widened || fitted.RequestsPerHour() > 60 {
		t.Fatalf("fitted = %v (%v an hour)", fitted, fitted.RequestsPerHour())
	}
	for _, k := range feed.Kinds {
		if fitted[k] != 3*time.Minute {
			t.Errorf("%s every %s, want 3m", k, fitted[k])
		}
	}
	// Per-feed settings that overshoot keep their proportions.
	over := Intervals{feed.TripUpdates: 30 * time.Second, feed.VehiclePositions: time.Minute, feed.ServiceAlerts: 2 * time.Minute}
	fitted, _ = over.FitQuota(60)
	if fitted.RequestsPerHour() > 60 || fitted[feed.VehiclePositions] != 2*fitted[feed.TripUpdates] {
		t.Errorf("fitted = %v (%v an hour)", fitted, fitted.RequestsPerHour())
	}
	if _, widened := over.FitQuota(0); widened {
		t.Error("a quota of 0 means no limit")
	}
}

// Between trip-update polls the boards stay current; once a poll is 90 s
// overdue they say stale.
func TestTripUpdatesNotStaleBetweenPolls(t *testing.T) {
	p, _, wall, _ := setup(t)
	ctx := context.Background()
	p.Poll(ctx)
	view := func() merge.StationView {
		p.Refresh(ctx)
		ev, ok := p.broker.Snapshot("station/palo-alto")
		if !ok {
			t.Fatal("no snapshot")
		}
		var v merge.StationView
		if err := json.Unmarshal(ev.Data, &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	if v := view(); v.Stale {
		t.Fatalf("just polled: stale (asOf %v, now %v)", v.AsOf, p.now())
	}
	asOf := *view().AsOf
	every := DefaultIntervals()[feed.TripUpdates]
	// Just before the next trip-updates poll: as old as a copy gets in normal running.
	wall.add(every - time.Second)
	if v := view(); v.Stale {
		t.Errorf("%s after the poll (copy %s old): stale", every-time.Second, p.now().Sub(asOf))
	}
	// The poll didn't happen, and it is now more than 90 s overdue.
	wall.add(every + merge.StaleAfter + 2*time.Second - p.now().Sub(asOf))
	if v := view(); !v.Stale {
		t.Errorf("copy %s old with polls every %s: not stale", p.now().Sub(asOf), every)
	}
}

// counting answers every feed and counts the fetches.
type counting struct {
	mu sync.Mutex
	n  map[feed.Kind]int
	*feed.Replay
}

func (c *counting) Fetch(ctx context.Context, k feed.Kind) ([]byte, error) {
	c.mu.Lock()
	c.n[k]++
	c.mu.Unlock()
	return c.Replay.Fetch(ctx, k)
}

// manualTickers stands in for time.NewTicker: the test fires each ticker by
// hand, so Run's schedule is checked without the wall clock (#94).
type manualTickers struct {
	mu sync.Mutex
	ts []manualTicker
}

type manualTicker struct {
	every time.Duration
	c     chan time.Time
}

func (m *manualTickers) new(every time.Duration) (<-chan time.Time, func()) {
	c := make(chan time.Time) // unbuffered: a fire returns once Run's goroutine has the tick
	m.mu.Lock()
	m.ts = append(m.ts, manualTicker{every, c})
	m.mu.Unlock()
	return c, func() {}
}

func (m *manualTickers) all() []manualTicker {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]manualTicker{}, m.ts...)
}

// Run polls each feed on its own interval: over one virtual second at 20,
// 100 and 200 ms, exactly 50, 10 and 5 fetches. Every tick is delivered
// (unlike time.Ticker, which drops ticks while a slow poll runs), so the count
// depends only on the intervals, not on how fast the machine merges.
func TestRunPollsEachFeedOnItsInterval(t *testing.T) {
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	rp, err := feed.LoadReplay("../../testdata/recorded", time.Now)
	if err != nil {
		t.Fatal(err)
	}
	src := &counting{n: map[feed.Kind]int{}, Replay: rp}
	every := Intervals{feed.TripUpdates: 20 * time.Millisecond, feed.VehiclePositions: 100 * time.Millisecond, feed.ServiceAlerts: 200 * time.Millisecond}
	tickers := &manualTickers{}
	p := NewPoller(Options{Schedule: s, Source: src, Now: rp.Now, Broker: sse.NewBroker(4), Every: every, NewTicker: tickers.new,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { p.Run(ctx, time.Hour); close(done) }()
	defer func() { cancel(); <-done }()

	deadline := time.Now().Add(30 * time.Second)
	waitFor := func(what string, ok func() bool) {
		t.Helper()
		for !ok() {
			if time.Now().After(deadline) {
				t.Fatalf("timed out waiting for %s", what)
			}
			time.Sleep(time.Millisecond)
		}
	}
	// Three feeds and the refresh.
	waitFor("Run's tickers", func() bool { return len(tickers.all()) == 4 })
	counts := func() (int, int, int) {
		src.mu.Lock()
		defer src.mu.Unlock()
		return src.n[feed.TripUpdates], src.n[feed.VehiclePositions], src.n[feed.ServiceAlerts]
	}
	for at := 10 * time.Millisecond; at <= time.Second; at += 10 * time.Millisecond {
		for _, tk := range tickers.all() {
			if at%tk.every == 0 {
				select {
				case tk.c <- time.Time{}:
				case <-time.After(time.Until(deadline)):
					t.Fatalf("at %s: the %s ticker's tick was not taken", at, tk.every)
				}
			}
		}
		wantTU, wantVP, wantSA := int(at/every[feed.TripUpdates]), int(at/every[feed.VehiclePositions]), int(at/every[feed.ServiceAlerts])
		waitFor(fmt.Sprintf("the polls due by %s", at), func() bool {
			tu, vp, sa := counts()
			return tu == wantTU && vp == wantVP && sa == wantSA
		})
	}
	// Nothing more arrives without a tick.
	time.Sleep(20 * time.Millisecond)
	if tu, vp, sa := counts(); tu != 50 || vp != 10 || sa != 5 {
		t.Errorf("fetches in one virtual second: tripupdates %d (every 20 ms, want 50), vehiclepositions %d (100 ms, want 10), servicealerts %d (200 ms, want 5)", tu, vp, sa)
	}
}
