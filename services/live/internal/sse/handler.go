package sse

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
)

// Heartbeat is how often every stream gets a `heartbeat` event, so proxies
// keep it open (Fly.io's closes connections idle for 60 s) and the client can
// tell a quiet stream from a hung one: it marks its view stale when nothing
// at all has arrived for 45 s. A comment line would keep the proxy happy, but
// EventSource never surfaces comments, so the client couldn't see it.
var Heartbeat = 15 * time.Second

// WriteTimeout is how long one event may take to leave for the client. A
// client that stops reading fills the socket's buffers and would hold its
// goroutine until TCP gives up, many minutes later; past this it counts as
// gone, and reconnects with Last-Event-ID. It is longer than two heartbeats,
// so a slow phone has time for the largest snapshot, and shorter than the 45 s
// of silence after which our own client gives the stream up. It limits each
// write, not the stream, which stays open for as long as it is read.
var WriteTimeout = 30 * time.Second

// Heartbeat and not-found events carry no id, so a client's Last-Event-ID
// stays on the last real event and resuming skips nothing.
const (
	EventHeartbeat = "heartbeat"
	EventNotFound  = "not-found"
)

// RetryMs is the reconnect delay the client is told to use.
const RetryMs = 3000

var tracer = otel.Tracer("github.com/pronei/caltrip/services/live/sse")

// Serve streams a topic to one client until it disconnects, stops
// reading for WriteTimeout, or is dropped.
// Last-Event-ID comes from the header EventSource sets on reconnect, or from
// a lastEventId query parameter for clients that cannot set headers.
func (b *Broker) Serve(w http.ResponseWriter, r *http.Request, name string) {
	rc := http.NewResponseController(w)
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("Connection", "keep-alive")
	h.Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	last := r.Header.Get("Last-Event-ID")
	if last == "" {
		last = r.URL.Query().Get("lastEventId")
	}
	sub, backlog := b.Subscribe(name, last)
	defer b.Unsubscribe(sub)

	bw := bufio.NewWriter(w)
	write := func(format string, args ...any) error {
		// Set before formatting: an event larger than bw's buffer starts going
		// out inside Fprintf. A writer without deadlines streams without one.
		if err := rc.SetWriteDeadline(time.Now().Add(WriteTimeout)); err != nil && !errors.Is(err, http.ErrNotSupported) {
			return err
		}
		fmt.Fprintf(bw, format, args...) // bw keeps the first error, and Flush returns it
		if err := bw.Flush(); err != nil {
			return err
		}
		return rc.Flush()
	}
	send := func(ev Event) error {
		_, span := tracer.Start(trace.ContextWithRemoteSpanContext(r.Context(), ev.Span), "sse.send",
			trace.WithSpanKind(trace.SpanKindServer),
			trace.WithAttributes(attribute.String("sse.topic", name), attribute.String("sse.event", ev.Type), attribute.String("sse.id", ev.ID)))
		defer span.End()
		return write("id: %s\nevent: %s\ndata: %s\n\n", ev.ID, ev.Type, ev.Data)
	}

	// The service's clock, so a client can line its countdowns up with a
	// replay's virtual time (and see that the stream is alive).
	heartbeat := func() error {
		return write("event: %s\ndata: {\"now\":%q}\n\n", EventHeartbeat, b.Now().UTC().Format(time.RFC3339))
	}

	fmt.Fprintf(bw, "retry: %d\n\n", RetryMs) // small enough to wait in bw for the first write
	for _, ev := range backlog {
		if err := send(ev); err != nil {
			return
		}
	}
	if err := heartbeat(); err != nil {
		return
	}

	tick := time.NewTicker(Heartbeat)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case ev, ok := <-sub.C:
			if !ok {
				return
			}
			if err := send(ev); err != nil {
				return
			}
		case <-tick.C:
			if err := heartbeat(); err != nil {
				return
			}
		}
	}
}

// NotFound answers a stream for a topic that doesn't exist. EventSource can't
// read the status of a failed response, so the answer is a 200 stream with
// one `not-found` event, and the client stops retrying. Other clients see the
// same event; /now/... still answers 404.
func NotFound(w http.ResponseWriter, msg string) {
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	data, _ := json.Marshal(map[string]any{"status": http.StatusNotFound, "error": msg})
	fmt.Fprintf(w, "event: %s\ndata: %s\n\n", EventNotFound, data)
}
