package sse

import (
	"bufio"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"go.opentelemetry.io/otel/trace"
)

func pub(b *Broker, topic string, n int) Event {
	return b.Publish(topic, "patch", []byte(fmt.Sprintf(`{"n":%d}`, n)), []byte(fmt.Sprintf(`{"full":%d}`, n)), trace.SpanContext{})
}

func TestSubscribeGetsSnapshotThenEvents(t *testing.T) {
	b := NewBroker(8)
	pub(b, "station/x", 1)
	s, backlog := b.Subscribe("station/x", "")
	defer b.Unsubscribe(s)
	if len(backlog) != 1 || backlog[0].Type != "snapshot" || string(backlog[0].Data) != `{"full":1}` {
		t.Fatalf("backlog = %+v", backlog)
	}
	ev := pub(b, "station/x", 2)
	got := <-s.C
	if got.ID != ev.ID || string(got.Data) != `{"n":2}` {
		t.Fatalf("got %+v", got)
	}
	// The snapshot carries the id of the event it includes, so resuming from
	// it skips nothing and repeats nothing.
	if backlog[0].Seq != 1 || got.Seq != 2 {
		t.Errorf("seqs %d, %d", backlog[0].Seq, got.Seq)
	}
}

func TestSubscribeBeforeFirstPublish(t *testing.T) {
	b := NewBroker(8)
	s, backlog := b.Subscribe("trip/526", "")
	defer b.Unsubscribe(s)
	if len(backlog) != 0 {
		t.Fatalf("backlog = %+v", backlog)
	}
	pub(b, "trip/526", 1)
	if got := <-s.C; got.Seq != 1 {
		t.Fatalf("got %+v", got)
	}
}

func TestResume(t *testing.T) {
	b := NewBroker(4)
	var ids []string
	for i := 1; i <= 6; i++ {
		ids = append(ids, pub(b, "t", i).ID)
	}
	// Ring holds 3..6.
	cases := []struct {
		name, last string
		want       []string // data of backlog
	}{
		{"missed two", ids[3], []string{`{"n":5}`, `{"n":6}`}},
		{"up to date", ids[5], nil},
		{"oldest still resumable", ids[1], []string{`{"n":3}`, `{"n":4}`, `{"n":5}`, `{"n":6}`}},
		{"fell out of the ring", ids[0], []string{`{"full":6}`}},
		{"other process", "zzz-3", []string{`{"full":6}`}},
		{"from the future", b.epoch + "-99", []string{`{"full":6}`}},
		{"garbage", "nope", []string{`{"full":6}`}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s, backlog := b.Subscribe("t", c.last)
			defer b.Unsubscribe(s)
			var got []string
			for _, e := range backlog {
				got = append(got, string(e.Data))
			}
			if strings.Join(got, ",") != strings.Join(c.want, ",") {
				t.Errorf("backlog = %v, want %v", got, c.want)
			}
		})
	}
}

func TestSlowSubscriberDropped(t *testing.T) {
	b := NewBroker(DefaultRing)
	s, _ := b.Subscribe("t", "")
	for i := 0; i < subscriberBuf+1; i++ {
		pub(b, "t", i)
	}
	n := 0
	for range s.C {
		n++
	}
	if n != subscriberBuf {
		t.Errorf("read %d buffered events before close, want %d", n, subscriberBuf)
	}
	if b.Clients() != 0 {
		t.Errorf("clients = %d", b.Clients())
	}
	b.Unsubscribe(s) // after a drop: must not double-close
}

func TestConcurrent(t *testing.T) {
	b := NewBroker(16)
	ctx, cancel := context.WithCancel(context.Background())
	var wg sync.WaitGroup
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func(w int) {
			defer wg.Done()
			for i := 0; ctx.Err() == nil; i++ {
				pub(b, fmt.Sprintf("t%d", w%2), i)
				if i%50 == 0 {
					time.Sleep(time.Millisecond)
				}
			}
		}(w)
	}
	for c := 0; c < 8; c++ {
		wg.Add(1)
		go func(c int) {
			defer wg.Done()
			last := ""
			for ctx.Err() == nil {
				s, backlog := b.Subscribe(fmt.Sprintf("t%d", c%2), last)
				if len(backlog) > 0 {
					last = backlog[len(backlog)-1].ID
				}
				prev := uint64(0)
			read:
				for i := 0; i < 20; i++ {
					select {
					case ev, ok := <-s.C:
						if !ok {
							break read
						}
						if prev != 0 && ev.Seq != prev+1 {
							t.Errorf("gap: %d after %d", ev.Seq, prev)
						}
						prev, last = ev.Seq, ev.ID
					case <-ctx.Done():
						break read
					}
				}
				b.Unsubscribe(s)
			}
		}(c)
	}
	time.Sleep(300 * time.Millisecond)
	cancel()
	wg.Wait()
	if b.Clients() != 0 {
		t.Errorf("clients left: %d", b.Clients())
	}
}

type sseEvent struct{ id, typ, data string }

func readEvents(t *testing.T, r *bufio.Reader, n int) []sseEvent {
	t.Helper()
	var out []sseEvent
	cur := sseEvent{}
	for len(out) < n {
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatalf("read: %v (got %d events)", err, len(out))
		}
		line = strings.TrimRight(line, "\n")
		switch {
		case line == "":
			// Heartbeats come between events whenever the clock says; callers count real events.
			if cur.typ != "" && cur.typ != EventHeartbeat {
				out = append(out, cur)
			}
			cur = sseEvent{}
		case strings.HasPrefix(line, "id: "):
			cur.id = line[4:]
		case strings.HasPrefix(line, "event: "):
			cur.typ = line[7:]
		case strings.HasPrefix(line, "data: "):
			cur.data = line[6:]
		}
	}
	return out
}

func TestServeAndResumeOverHTTP(t *testing.T) {
	b := NewBroker(8)
	pub(b, "station/x", 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { b.Serve(w, r, "station/x") }))
	defer srv.Close()

	get := func(last string) (*http.Response, *bufio.Reader) {
		req, _ := http.NewRequest("GET", srv.URL, nil)
		if last != "" {
			req.Header.Set("Last-Event-ID", last)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return resp, bufio.NewReader(resp.Body)
	}

	resp, r := get("")
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content-type %q", ct)
	}
	first := readEvents(t, r, 1)[0]
	if first.typ != "snapshot" || first.data != `{"full":1}` {
		t.Fatalf("first = %+v", first)
	}
	pub(b, "station/x", 2)
	second := readEvents(t, r, 1)[0]
	if second.typ != "patch" || second.data != `{"n":2}` {
		t.Fatalf("second = %+v", second)
	}
	resp.Body.Close()

	// Disconnected; two events happen; reconnect with the last id seen.
	pub(b, "station/x", 3)
	pub(b, "station/x", 4)
	resp, r = get(second.id)
	defer resp.Body.Close()
	got := readEvents(t, r, 2)
	if got[0].data != `{"n":3}` || got[1].data != `{"n":4}` {
		t.Fatalf("resumed = %+v", got)
	}
}

func TestHeartbeat(t *testing.T) {
	old := Heartbeat
	Heartbeat = 20 * time.Millisecond
	defer func() { Heartbeat = old }()
	b := NewBroker(8)
	b.Now = func() time.Time { return time.Date(2026, 10, 29, 0, 49, 55, 0, time.UTC) }
	pub(b, "t", 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { b.Serve(w, r, "t") }))
	defer srv.Close()
	resp, err := http.Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	r := bufio.NewReader(resp.Body)
	// The snapshot, then a heartbeat at once (the client learns the service's clock), then one every tick.
	var got []sseEvent
	deadline := time.After(2 * time.Second)
	for len(got) < 3 {
		evC := make(chan sseEvent, 1)
		go func() { evC <- readOne(r) }()
		select {
		case ev := <-evC:
			got = append(got, ev)
		case <-deadline:
			t.Fatalf("got %+v, want a snapshot and two heartbeats", got)
		}
	}
	if got[0].typ != "snapshot" {
		t.Errorf("first = %+v", got[0])
	}
	for _, ev := range got[1:] {
		// No id: Last-Event-ID stays on the last real event.
		if ev.typ != EventHeartbeat || ev.id != "" || ev.data != `{"now":"2026-10-29T00:49:55Z"}` {
			t.Errorf("heartbeat = %+v", ev)
		}
	}
}

// readOne reads the next event of any type, heartbeats included.
func readOne(r *bufio.Reader) sseEvent {
	cur := sseEvent{}
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return cur
		}
		line = strings.TrimRight(line, "\n")
		switch {
		case line == "" && cur.typ != "":
			return cur
		case strings.HasPrefix(line, "id: "):
			cur.id = line[4:]
		case strings.HasPrefix(line, "event: "):
			cur.typ = line[7:]
		case strings.HasPrefix(line, "data: "):
			cur.data = line[6:]
		}
	}
}

func TestNotFound(t *testing.T) {
	rec := httptest.NewRecorder()
	NotFound(rec, "unknown station atlantis")
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "text/event-stream" {
		t.Fatalf("%d %v", rec.Code, rec.Header())
	}
	ev := readOne(bufio.NewReader(rec.Body))
	if ev.typ != EventNotFound || ev.id != "" || ev.data != `{"error":"unknown station atlantis","status":404}` {
		t.Errorf("event = %+v", ev)
	}
}
