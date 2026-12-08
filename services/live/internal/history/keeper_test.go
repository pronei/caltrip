package history

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"
)

func quiet() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func TestWritesOnlyWhatChanged(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	f := NewFake()
	k := New(Options{Store: f, Location: s.Location, Now: c.now, Log: quiet()})
	k.Tick(context.Background())
	if f.Gets != Keep || f.Puts != 0 {
		t.Fatalf("first tick: %d gets, %d puts; want the last %d days read, nothing written", f.Gets, f.Puts, Keep)
	}
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")}))
	k.Tick(context.Background())
	if f.Gets != Keep || f.Puts != 1 {
		t.Fatalf("after a copy: %d gets, %d puts; want one write", f.Gets, f.Puts)
	}
	var d Day
	b, _ := f.Object("days/2026-12-08.json")
	if err := json.Unmarshal(b, &d); err != nil || d.Trains["100"] == nil || *d.Trains["100"].LateSec != 180 || d.Source != "511" {
		t.Fatalf("object = %s (%v)", b, err)
	}
	k.Tick(context.Background())
	if f.Puts != 1 {
		t.Errorf("nothing changed and it wrote again (%d puts)", f.Puts)
	}
	if h := k.Health(); !h.Kept || h.Writes != 1 || h.Pending != 0 || h.Unread != 0 || h.LastWrite == nil {
		t.Errorf("health = %+v", h)
	}
}

func TestADayIsntWrittenBeforeItIsRead(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	f := NewFake()
	// What an earlier process wrote today: 901 the night before is in
	// yesterday's, and 100 isn't today's yet.
	f.Objects["days/2026-12-08.json"] = []byte(`{"date":"2026-12-08","source":"511","trains":{"200":{"lateSec":60,"predictedAt":"2026-12-08T15:00:00Z","arrivesAt":"2026-12-08T15:30:00Z","seenAt":"2026-12-08T15:00:00Z"}}}`)
	f.Fail = errors.New("history: r2 get: HTTP 503")
	k := New(Options{Store: f, Location: s.Location, Now: c.now, Log: quiet()})
	k.Tick(context.Background())
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")}))
	k.Tick(context.Background())
	if f.Puts != 0 {
		t.Fatalf("wrote %d objects without having read them", f.Puts)
	}
	if h := k.Health(); h.Unread != Keep || h.LastError == "" {
		t.Errorf("health = %+v, want every day unread and the error", h)
	}
	f.mu.Lock()
	f.Fail = nil
	f.mu.Unlock()
	k.Tick(context.Background())
	var d Day
	b, _ := f.Object("days/2026-12-08.json")
	json.Unmarshal(b, &d)
	if len(d.Trains) != 2 || d.Trains["200"] == nil || d.Trains["100"] == nil {
		t.Fatalf("after the store came back: %s, want 200 kept and 100 added", b)
	}
}

func TestAFailedWriteIsTriedAgain(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	f := NewFake()
	k := New(Options{Store: f, Location: s.Location, Now: c.now, Log: quiet()})
	k.Tick(context.Background())
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")}))
	f.mu.Lock()
	f.Fail = errors.New("history: r2 put days/2026-12-08.json: HTTP 500")
	f.mu.Unlock()
	k.Tick(context.Background())
	if h := k.Health(); h.Pending != 1 || h.Failures != 1 || h.LastError == "" {
		t.Fatalf("health after a failed write = %+v", h)
	}
	f.mu.Lock()
	f.Fail = nil
	f.mu.Unlock()
	k.Tick(context.Background())
	if _, ok := f.Object("days/2026-12-08.json"); !ok {
		t.Fatal("not written at the next tick")
	}
	if h := k.Health(); h.Pending != 0 || h.LastError != "" {
		t.Errorf("health = %+v", h)
	}
}

func TestWithoutAStoreHistoryIsInMemory(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	k := New(Options{Location: s.Location, Now: c.now, Why: "the four R2 secrets aren't set"})
	k.Tick(context.Background())
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")}))
	h := k.Health()
	if h.Kept || h.Note != "the four R2 secrets aren't set" || h.Days != 1 || h.Since != "2026-12-08" {
		t.Errorf("health = %+v", h)
	}
}

func TestOldDaysLeaveMemory(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-11-01 08:05")}
	k := New(Options{Location: s.Location, Now: c.now})
	see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-11-01 08:23")}))
	c.t = pt(t, s, "2026-12-08 08:05")
	k.Tick(context.Background())
	if len(k.Days()) != 0 {
		t.Errorf("Nov 1 still in memory on Dec 8: %+v", k.Days())
	}
}

// A store that never answers holds only the writer.
func TestAHangingStoreHoldsOnlyTheWriter(t *testing.T) {
	s := line(t)
	c := &fixedClock{t: pt(t, s, "2026-12-08 08:05")}
	f := NewFake()
	f.Block, f.IgnoreContext = make(chan struct{}), true
	defer close(f.Block)
	k := New(Options{Store: f, Location: s.Location, Now: c.now, Log: quiet()})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go k.Run(ctx)
	done := make(chan struct{})
	go func() {
		see(k, s, c.now, copyOf(c.t, "100", false, upd{station: "c", at: pt(t, s, "2026-12-08 08:23")}))
		k.Health()
		k.Days()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Observe or Health waited on the store")
	}
}
