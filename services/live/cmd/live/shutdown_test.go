package main

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/getsentry/sentry-go"

	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/reminders"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

// slowPut is a store whose writes take a while, as R2's do.
type slowPut struct {
	*history.Fake
	wait time.Duration
}

func (s slowPut) Put(ctx context.Context, key string, body []byte) error {
	select {
	case <-time.After(s.wait):
		return s.Fake.Put(ctx, key, body)
	case <-ctx.Done():
		return ctx.Err()
	}
}

// Runs seen since the last write reach the store before shutdown returns: the
// process exits right after it.
func TestShutdownWaitsForTheLastHistoryWrite(t *testing.T) {
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	now := time.Date(2026, 12, 8, 16, 5, 0, 0, time.UTC)
	store := history.NewFake()
	k := history.New(history.Options{Store: slowPut{store, 300 * time.Millisecond}, Location: time.UTC, Now: func() time.Time { return now }, Log: quiet})
	k.Tick(context.Background()) // a day is written only once it has been read
	k.Observe(&now, map[string]*merge.TripView{"100": {ServiceDate: "2026-12-08", Status: "cancelled"}})

	ctx, signal := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		k.Run(ctx)
	}()
	signal()
	if err := shutdown(quiet, &http.Server{}, shutdownTimeout, lastWrite{done: done, late: "late"}); err != nil {
		t.Fatal(err)
	}
	if b, ok := store.Object("days/2026-12-08.json"); !ok || !strings.Contains(string(b), `"100"`) {
		t.Errorf("shutdown returned before the last write: object %q", b)
	}
}

// A write that never ends can't hold the process past the limit, and the log
// says what may be lost.
func TestShutdownGivesUpOnAHangingHistoryWrite(t *testing.T) {
	var logs bytes.Buffer
	start := time.Now()
	if err := shutdown(slog.New(slog.NewTextHandler(&logs, nil)), &http.Server{}, 50*time.Millisecond,
		lastWrite{done: make(chan struct{}), late: "history: the last write didn't finish"}, lastWrite{done: make(chan struct{}), late: "reminders: the last write didn't finish"}); err != nil {
		t.Fatal(err)
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("waited %s", d)
	}
	for _, want := range []string{"history: the last write didn't finish", "reminders: the last write didn't finish"} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("logs: %s", logs.String())
		}
	}
}

// anyTrip is an operator whose timetable has every departure asked for.
type anyTrip struct{}

func (anyTrip) Resolve(_, _ string, _ time.Time) (reminders.Names, error) {
	return reminders.Names{}, nil
}
func (anyTrip) Live(_, _ string, _ time.Time) (reminders.Live, bool) { return reminders.Live{}, false }

// A reminder set by a request still open when the signal arrives is stored: its
// client is told it was. A request that never ends doesn't stop that.
func TestShutdownStoresARemindersRequestStillOpen(t *testing.T) {
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	keys, err := webpush.Generate()
	if err != nil {
		t.Fatal(err)
	}
	for _, hangs := range []bool{false, true} {
		store := history.NewFake()
		s := reminders.New(reminders.Options{Operators: map[string]reminders.Operator{"any": anyTrip{}},
			Push: &webpush.Sender{Keys: keys}, Store: slowPut{store, 100 * time.Millisecond}, Log: quiet})
		lead := 10
		q := reminders.Request{Kind: "depart", Operator: "any", Trip: "1", Stop: "a", ScheduledAt: time.Now().Add(time.Hour).Format(time.RFC3339), LeadMinutes: &lead}
		q.Subscription.Endpoint = "https://fcm.googleapis.com/fcm/send/x"
		q.Subscription.Keys.P256dh, q.Subscription.Keys.Auth = keys.Public(), "AAAAAAAAAAAAAAAAAAAAAA"

		ctx, signal := context.WithCancel(context.Background())
		open, never := make(chan struct{}), make(chan struct{})
		srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
			close(open)
			<-ctx.Done()
			time.Sleep(300 * time.Millisecond) // well after a write begun by the signal
			if _, _, err := s.Put(q, ""); err != nil {
				t.Error(err)
			}
			if hangs {
				<-never
			}
		}))
		w := runReminders(s)
		answered := make(chan error, 1)
		go func() {
			resp, err := http.Get(srv.URL)
			if err == nil {
				resp.Body.Close()
			}
			answered <- err
		}()
		<-open
		signal()
		start := time.Now()
		if err := shutdown(quiet, srv.Config, shutdownTimeout, w); (err != nil) != hangs {
			t.Errorf("hangs %v: %v", hangs, err)
		}
		if d := time.Since(start); d > shutdownTimeout+time.Second {
			t.Errorf("hangs %v: waited %s", hangs, d)
		}
		if b, _ := store.Object(reminders.Object); !strings.Contains(string(b), q.Subscription.Endpoint) {
			t.Errorf("hangs %v: shutdown returned without the reminder stored: %q", hangs, b)
		}
		if err := <-answered; (err != nil) != hangs {
			t.Errorf("hangs %v: the client got %v", hangs, err)
		}
		close(never)
		srv.Close()
	}
}

// Sentry's middleware wraps the response writer; the stream handler must
// still reach the server's write deadline and flush through it.
func TestSentryWriterKeepsDeadlinesAndFlush(t *testing.T) {
	hub := sentry.CurrentHub()
	old := hub.Client()
	client, err := sentry.NewClient(sentry.ClientOptions{}) // no DSN: nothing is sent
	if err != nil {
		t.Fatal(err)
	}
	hub.BindClient(client)
	defer hub.BindClient(old)
	srv := httptest.NewServer(withSentry(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		rc := http.NewResponseController(w)
		if err := rc.SetWriteDeadline(time.Now().Add(time.Minute)); err != nil {
			t.Errorf("SetWriteDeadline: %v", err)
		}
		if err := rc.Flush(); err != nil {
			t.Errorf("Flush: %v", err)
		}
	})))
	defer srv.Close()
	resp, err := http.Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
}
