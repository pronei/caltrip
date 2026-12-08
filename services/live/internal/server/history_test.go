package server

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

// replayHistory polls the evening recording (Thursday 2026-10-29, 5:50 to
// 6:01 PM, twelve polls) from poll from up to poll to, with history kept by k,
// and returns the trains 511 named in the copies it read.
func replayHistory(t *testing.T, s *schedule.Schedule, k func(now func() time.Time) *history.Keeper, from, to int) (*history.Keeper, map[string]bool) {
	t.Helper()
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/evening", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	keeper := k(rp.Now)
	p := NewPoller(Options{Schedule: s, Source: rp, Now: rp.Now, Broker: sse.NewBroker(16), History: keeper,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	seen := map[string]bool{}
	for i := 0; i < to; i++ {
		if i >= from {
			p.Poll(context.Background(), feed.TripUpdates)
			p.mu.Lock()
			for _, e := range p.feeds[feed.TripUpdates].good.Msg.GetEntity() {
				if tr, ok := s.TrainByTrip(e.GetTripUpdate().GetTrip().GetTripId()); ok {
					seen[string(tr.Number)] = true
				}
			}
			p.mu.Unlock()
		}
		wall.add(61 * time.Second)
	}
	return keeper, seen
}

func eveningSchedule(t *testing.T) *schedule.Schedule {
	t.Helper()
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestHistoryRecordsTheEveningReplay(t *testing.T) {
	s := eveningSchedule(t)
	k, seen := replayHistory(t, s, func(now func() time.Time) *history.Keeper {
		return history.New(history.Options{Location: s.Location, Now: now, Replay: true})
	}, 0, 12)
	days := k.Days()
	if len(days) != 1 || days[0].Date != "2026-10-29" || days[0].Source != "replay" {
		t.Fatalf("days = %+v, want Thursday 2026-10-29 alone, from the replay", days)
	}
	trains := days[0].Trains
	if len(trains) < 15 {
		t.Errorf("%d trains recorded, want the evening's 20 or so", len(trains))
	}
	predicted := 0
	for n, r := range trains {
		if !seen[n] {
			t.Errorf("train %s recorded but 511 never named it", n)
		}
		if r.LateSec != nil {
			predicted++
			if !r.PredictedAt.Before(*r.ArrivesAt) {
				t.Errorf("train %s: lateness from a copy at %s, after the arrival it predicted (%s)", n, r.PredictedAt, r.ArrivesAt)
			}
		}
	}
	t.Logf("%d trains recorded, %d with their last stop predicted", len(trains), predicted)
	if predicted == 0 {
		t.Errorf("no train's last stop predicted in the evening's copies")
	}
}

func TestHistoryTrainsRoute(t *testing.T) {
	s := eveningSchedule(t)
	// After the evening, at 1 AM, every train recorded has finished.
	var later time.Time
	k, _ := replayHistory(t, s, func(now func() time.Time) *history.Keeper {
		return history.New(history.Options{Location: s.Location, Replay: true, Now: func() time.Time {
			if !later.IsZero() {
				return later
			}
			return now()
		}})
	}, 0, 12)
	later = time.Date(2026, 10, 30, 8, 0, 0, 0, time.UTC)
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: feed.Mux{}, Broker: b, History: k, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	defer srv.Close()

	var f history.File
	resp := getJSON(t, srv.URL+"/history/trains", &f)
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Cache-Control") != "public, max-age=3600" || resp.Header.Get("ETag") == "" {
		t.Fatalf("status %d, headers %v", resp.StatusCode, resp.Header)
	}
	if f.Source != "replay" || f.Since == nil || *f.Since != "2026-10-29" || f.OnTimeUnderMinutes != 6 || len(f.Trains) == 0 {
		t.Errorf("file = %+v", f)
	}
	for n, tr := range f.Trains {
		if tr.D7.Days != 1 || tr.D30.Days != 1 {
			t.Errorf("train %s = %+v, want one day in each span", n, tr)
		}
	}
	req, _ := http.NewRequest(http.MethodGet, srv.URL+"/history/trains", nil)
	req.Header.Set("If-None-Match", resp.Header.Get("ETag"))
	again, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	again.Body.Close()
	if again.StatusCode != http.StatusNotModified {
		t.Errorf("revalidation = %d, want 304", again.StatusCode)
	}
}
