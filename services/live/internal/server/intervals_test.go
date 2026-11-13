package server

import (
	"context"
	"encoding/json"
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

// The defaults fit 511's 60 requests an hour per key, with room for a restart.
func TestDefaultIntervalsFitTheQuota(t *testing.T) {
	iv := DefaultIntervals()
	if got := iv.RequestsPerHour(); got > 60 || got != 58 {
		t.Errorf("default intervals cost %v requests an hour, want 58 (at most 60)", got)
	}
	if fitted, widened := iv.FitQuota(60); widened || fitted[feed.TripUpdates] != 90*time.Second {
		t.Errorf("defaults widened under a 60 quota: %v", fitted)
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

// Run polls each feed on its own interval.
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
	p := NewPoller(Options{Schedule: s, Source: src, Now: rp.Now, Broker: sse.NewBroker(4), Every: every,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	ctx, cancel := context.WithTimeout(context.Background(), 1050*time.Millisecond)
	defer cancel()
	p.Run(ctx, time.Hour)
	src.mu.Lock()
	defer src.mu.Unlock()
	tu, vp, sa := src.n[feed.TripUpdates], src.n[feed.VehiclePositions], src.n[feed.ServiceAlerts]
	// Generous bounds: under -race a poll takes a while, so fast tickers drop ticks.
	if sa < 3 || sa > 6 || vp < 6 || vp > 11 || tu <= vp {
		t.Errorf("fetches in ~1 s: tripupdates %d (every 20 ms), vehiclepositions %d (100 ms), servicealerts %d (200 ms)", tu, vp, sa)
	}
}
