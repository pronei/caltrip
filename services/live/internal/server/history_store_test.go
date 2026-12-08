package server

import (
	"bufio"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

// A restart mid-replay reads what the first process wrote and goes on: the
// record is the same as one process's, with no train counted twice.
func TestHistoryRestartMidDayMatchesOneProcess(t *testing.T) {
	s := eveningSchedule(t)
	opts := func(store history.Store) func(now func() time.Time) *history.Keeper {
		return func(now func() time.Time) *history.Keeper {
			return history.New(history.Options{Store: store, Location: s.Location, Now: now, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
		}
	}
	one, _ := replayHistory(t, s, opts(nil), 0, 12)

	store := history.NewFake()
	first, _ := replayHistory(t, s, func(now func() time.Time) *history.Keeper {
		k := opts(store)(now)
		k.Tick(context.Background()) // reads the (empty) store before the first copy
		return k
	}, 0, 6)
	first.Tick(context.Background())
	if _, ok := store.Object("days/2026-10-29.json"); !ok {
		t.Fatal("the first process wrote nothing")
	}
	second, _ := replayHistory(t, s, func(now func() time.Time) *history.Keeper {
		k := opts(store)(now)
		k.Tick(context.Background())
		return k
	}, 6, 12)

	want, got := one.Days()[0].Trains, second.Days()[0].Trains
	if len(got) != len(want) {
		t.Fatalf("after a restart %d trains, one process %d", len(got), len(want))
	}
	for n, w := range want {
		g := got[n]
		if g == nil || g.Cancelled != w.Cancelled || !eqSec(g.LateSec, w.LateSec) {
			t.Errorf("train %s after a restart = %+v, one process %+v", n, g, w)
		}
	}
}

func eqSec(a, b *int) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

// Made-up credentials: none is a real account or key.
const (
	fakeAccount = "acct0123456789abcdef"
	fakeKeyID   = "KEYID0123456789TEST"
	fakeSecret  = "SECRETsecretSECRETsecret0123456789/+"
)

// After a refused write, nothing the service says (its logs, /healthz) holds
// the account, the key, the secret or a signature, though R2's refusal echoes
// them.
func TestHistoryFailureLeaksNoSecret(t *testing.T) {
	r2 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if r.Method == http.MethodGet {
			w.WriteHeader(http.StatusNotFound) // nothing kept yet: every day reads as new
			io.WriteString(w, `<Error><Code>NoSuchKey</Code></Error>`)
			return
		}
		w.WriteHeader(http.StatusForbidden)
		io.WriteString(w, `<Error><Code>SignatureDoesNotMatch</Code><AWSAccessKeyId>`+fakeKeyID+`</AWSAccessKeyId>`+
			`<StringToSign>`+auth+`</StringToSign><CanonicalRequest>PUT /`+fakeAccount+`</CanonicalRequest></Error>`)
	}))
	defer r2.Close()
	var logs strings.Builder
	log := slog.New(slog.NewJSONHandler(&logs, nil))
	s := eveningSchedule(t)
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/evening", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	store := &history.R2{AccountID: fakeAccount, Bucket: "caltrip-history", AccessKeyID: fakeKeyID, SecretAccessKey: fakeSecret, Endpoint: r2.URL}
	k := history.New(history.Options{Store: store, Location: s.Location, Now: rp.Now, Log: log})
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: rp, Now: rp.Now, Broker: b, History: k, Log: log})
	k.Tick(context.Background()) // every day read, none kept yet
	p.Poll(context.Background(), feed.TripUpdates)
	k.Tick(context.Background())
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	defer srv.Close()
	resp, err := http.Get(srv.URL + "/healthz")
	if err != nil {
		t.Fatal(err)
	}
	health, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(health), `"history":{"kept":true`) || !strings.Contains(string(health), "HTTP 403") {
		t.Errorf("/healthz doesn't report the refusal: %s", health)
	}
	if !strings.Contains(logs.String(), "history: write failed") {
		t.Errorf("the refusal wasn't logged: %s", logs.String())
	}
	for _, where := range []struct{ name, text string }{{"logs", logs.String()}, {"/healthz", string(health)}} {
		for _, secret := range []string{fakeAccount, fakeKeyID, fakeSecret, "Signature", "StringToSign", "AWS4-HMAC", "Credential", r2.URL} {
			if strings.Contains(where.text, secret) {
				t.Errorf("%s hold %q", where.name, secret)
			}
		}
	}
}

// With a store that never answers, polls and streams keep their time.
func TestHistoryHangingStoreDelaysNothing(t *testing.T) {
	s := eveningSchedule(t)
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/evening", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	f := history.NewFake()
	f.Block, f.IgnoreContext = make(chan struct{}), true
	defer close(f.Block)
	k := history.New(history.Options{Store: f, Location: s.Location, Now: rp.Now, Every: time.Millisecond,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go k.Run(ctx) // stuck in its first read for good
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: rp, Now: rp.Now, Broker: b, History: k, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, nil, nil))
	defer srv.Close()
	for i := 0; i < 4; i++ {
		start := time.Now()
		p.Poll(context.Background())
		if d := time.Since(start); d > time.Second {
			t.Fatalf("poll %d took %s with the store hanging", i, d)
		}
		wall.add(61 * time.Second)
	}
	client := &http.Client{Timeout: 2 * time.Second}
	for _, path := range []string{"/healthz", "/history/trains", "/now/vehicles", "/now/trip/" + firstTrain(t, p)} {
		resp, err := client.Get(srv.URL + path)
		if err != nil {
			t.Fatalf("%s with the store hanging: %v", path, err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Errorf("%s = %d", path, resp.StatusCode)
		}
	}
	// A stream's first event comes at once.
	resp, err := client.Get(srv.URL + "/sse/vehicles")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	line, err := bufio.NewReader(resp.Body).ReadString('\n')
	if err != nil || line == "" {
		t.Fatalf("stream's first line: %q, %v", line, err)
	}
	if h := k.Health(); h.Unread == 0 {
		t.Errorf("the hanging store's days read as read: %+v", h)
	}
}

func firstTrain(t *testing.T, p *Poller) string {
	t.Helper()
	p.mu.Lock()
	defer p.mu.Unlock()
	for n, v := range p.state.Trips {
		if v.Status == "running" {
			return n
		}
	}
	t.Fatal("no train running in the evening replay")
	return ""
}
