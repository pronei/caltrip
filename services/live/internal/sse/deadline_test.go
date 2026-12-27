package sse

import (
	"bytes"
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel/trace"
)

func shortWriteTimeout(t *testing.T, d time.Duration) {
	old := WriteTimeout
	WriteTimeout = d
	t.Cleanup(func() { WriteTimeout = old })
}

// A client that connects and never reads leaves the handler after
// WriteTimeout, not when TCP gives up.
func TestServeLeavesAClientThatStopsReading(t *testing.T) {
	shortWriteTimeout(t, 100*time.Millisecond)
	b := NewBroker(8)
	// Far more than the socket buffers on both sides hold.
	b.Publish("t", "patch", nil, bytes.Repeat([]byte("x"), 32<<20), trace.SpanContext{})
	returned := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer close(returned)
		b.Serve(w, r, "t")
	}))
	defer srv.Close()
	conn, err := net.Dial("tcp", srv.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close() // before srv.Close, which waits for the handler
	if _, err := conn.Write([]byte("GET / HTTP/1.1\r\nHost: x\r\n\r\n")); err != nil {
		t.Fatal(err)
	}
	select {
	case <-returned:
	case <-time.After(5 * time.Second):
		t.Fatal("the handler is still writing to a client that doesn't read")
	}
	if n := b.Clients(); n != 0 {
		t.Errorf("clients = %d", n)
	}
}

// stuckWriter takes `after` writes, then blocks each one until its deadline,
// as a full socket does.
type stuckWriter struct {
	*httptest.ResponseRecorder
	after     int
	deadline  time.Time
	deadlines int
}

func (w *stuckWriter) SetWriteDeadline(d time.Time) error {
	w.deadline = d
	w.deadlines++
	return nil
}

func (w *stuckWriter) Write(p []byte) (int, error) {
	if w.after > 0 {
		w.after--
		return w.ResponseRecorder.Write(p)
	}
	time.Sleep(time.Until(w.deadline))
	return 0, os.ErrDeadlineExceeded
}

// The deadline is renewed for each write: a stream that is read lives past
// WriteTimeout, and ends at the first write that blocks.
func TestEachWriteGetsItsOwnDeadline(t *testing.T) {
	shortWriteTimeout(t, 60*time.Millisecond)
	old := Heartbeat
	Heartbeat = 25 * time.Millisecond
	defer func() { Heartbeat = old }()
	w := &stuckWriter{ResponseRecorder: httptest.NewRecorder(), after: 6}
	start := time.Now()
	NewBroker(8).Serve(w, httptest.NewRequest("GET", "/", nil), "t")
	// One heartbeat at once, five ticks, then the seventh write blocks.
	if w.deadlines != 7 || strings.Count(w.Body.String(), "event: heartbeat") != 6 {
		t.Errorf("%d deadlines, body %q; want one deadline for each of 7 writes", w.deadlines, w.Body.String())
	}
	if d := time.Since(start); d < 2*WriteTimeout {
		t.Errorf("the stream ended after %s, at the first write's deadline", d)
	}
}

// A writer without deadlines (http.ErrNotSupported) streams as before.
func TestServeWithoutDeadlineSupport(t *testing.T) {
	b := NewBroker(8)
	pub(b, "t", 1)
	rec := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/", nil)
	if err := http.NewResponseController(rec).SetWriteDeadline(time.Now()); err == nil {
		t.Skip("the recorder has deadlines now; this test needs a writer without them")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 50*time.Millisecond)
	defer cancel()
	b.Serve(rec, r.WithContext(ctx), "t")
	if body := rec.Body.String(); !strings.Contains(body, `{"full":1}`) || !strings.Contains(body, "event: heartbeat") {
		t.Errorf("body %q", body)
	}
}
