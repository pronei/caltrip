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

// The defaults: Caltrain's three as before (152 an hour) and the two regional
// feeds (84 an hour); BART's own feed costs 511 nothing. 236 in all, under
// the 240 the map rework may spend and inside 0.9 of five keys' 300.
func TestDefaultCost(t *testing.T) {
	iv := DefaultIntervals()
	if got := iv.RequestsPerHour(); got != 236 {
		t.Errorf("default intervals cost %v requests an hour, want 236", got)
	}
	if iv[feed.VehiclePositions] != 60*time.Second || iv[feed.TripUpdates] != 45*time.Second || iv[feed.ServiceAlerts] != 5*time.Minute {
		t.Errorf("Caltrain's intervals changed: %v", iv)
	}
	if iv[feed.RegionalVehiclePositions] != 60*time.Second || iv[feed.RegionalTripUpdates] != 150*time.Second || iv[feed.BARTTripUpdates] != 30*time.Second {
		t.Errorf("network intervals: %v", iv)
	}
}

func TestBARTCostsNothing(t *testing.T) {
	iv := DefaultIntervals()
	iv[feed.BARTTripUpdates] = time.Second
	if got := iv.RequestsPerHour(); got != 236 {
		t.Errorf("polling BART every second costs %v of 511's requests", got)
	}
}

// #153: the budget is 0.9 of what the usable keys allow, never all of it.
func TestQuota(t *testing.T) {
	for _, c := range []struct{ keys, want int }{{5, 270}, {4, 216}, {3, 162}, {2, 108}, {1, 54}, {0, 0}} {
		if got := Quota(c.keys, 60); got != c.want {
			t.Errorf("Quota(%d, 60) = %d, want %d", c.keys, got, c.want)
		}
	}
}

func TestFitFiveKeys(t *testing.T) {
	fitted, widened := DefaultIntervals().FitQuota(Quota(5, 60))
	if widened || fitted.RequestsPerHour() != 236 {
		t.Errorf("five keys: %v (%v an hour), widened %v", fitted, fitted.RequestsPerHour(), widened)
	}
}

func TestFitFourKeysSlowsRegionalOnly(t *testing.T) {
	fitted, widened := DefaultIntervals().FitQuota(216)
	if !widened || fitted.RequestsPerHour() > 216 {
		t.Fatalf("four keys: %v (%v an hour)", fitted, fitted.RequestsPerHour())
	}
	def := DefaultIntervals()
	for _, k := range append(append([]feed.Kind{}, feed.Kinds...), feed.BARTTripUpdates) {
		if fitted[k] != def[k] {
			t.Errorf("%s every %s, want %s unchanged", k, fitted[k], def[k])
		}
	}
	if fitted[feed.RegionalVehiclePositions] != 79*time.Second || fitted[feed.RegionalTripUpdates] != 197*time.Second {
		t.Errorf("regional: positions %s (want 79s), trip updates %s (want 197s)", fitted[feed.RegionalVehiclePositions], fitted[feed.RegionalTripUpdates])
	}
}

func TestFitThreeKeysSwitchesRegionalOff(t *testing.T) {
	fitted, _ := DefaultIntervals().FitQuota(162)
	if fitted[feed.RegionalVehiclePositions] != 0 || fitted[feed.RegionalTripUpdates] != 0 {
		t.Errorf("regional not off: %v", fitted)
	}
	if fitted[feed.TripUpdates] != 45*time.Second || fitted[feed.BARTTripUpdates] != 30*time.Second || fitted.RequestsPerHour() != 152 {
		t.Errorf("three keys: %v (%v an hour)", fitted, fitted.RequestsPerHour())
	}
}

func TestFitOneKeyStretchesCaltrain(t *testing.T) {
	fitted, _ := DefaultIntervals().FitQuota(54)
	want := Intervals{feed.TripUpdates: 127 * time.Second, feed.VehiclePositions: 169 * time.Second, feed.ServiceAlerts: 845 * time.Second,
		feed.RegionalTripUpdates: 0, feed.RegionalVehiclePositions: 0, feed.BARTTripUpdates: 30 * time.Second}
	for k, d := range want {
		if fitted[k] != d {
			t.Errorf("one key: %s every %s, want %s", k, fitted[k], d)
		}
	}
	if fitted.RequestsPerHour() > 54 {
		t.Errorf("one key: %v an hour", fitted.RequestsPerHour())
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
