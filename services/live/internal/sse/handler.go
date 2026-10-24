package sse

import (
	"bufio"
	"fmt"
	"net/http"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
)

// Heartbeat is how often an idle stream gets a comment line, so proxies and
// load balancers keep it open.
var Heartbeat = 15 * time.Second

// RetryMs is the reconnect delay the client is told to use.
const RetryMs = 3000

var tracer = otel.Tracer("github.com/pronei/caltrip/services/live/sse")

// Serve streams a topic to one client until it disconnects or is dropped.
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
	flush := func() error {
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
		fmt.Fprintf(bw, "id: %s\nevent: %s\ndata: %s\n\n", ev.ID, ev.Type, ev.Data)
		return flush()
	}

	fmt.Fprintf(bw, "retry: %d\n\n", RetryMs)
	for _, ev := range backlog {
		if err := send(ev); err != nil {
			return
		}
	}
	if err := flush(); err != nil {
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
			fmt.Fprint(bw, ": ping\n\n")
			if err := flush(); err != nil {
				return
			}
		}
	}
}
