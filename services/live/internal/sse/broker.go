// Package sse fans events out to Server-Sent Events clients, one topic per
// station or trip, and keeps a ring of recent events per topic so a client
// that reconnects with Last-Event-ID gets exactly what it missed.
package sse

import (
	"context"
	"strconv"
	"strings"
	"sync"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
	"go.opentelemetry.io/otel/trace"
)

// Event ids are "<epoch>-<seq>": epoch is fixed per process, seq counts per
// topic. An id from another process (a restart, another replica) cannot be
// resumed and gets a snapshot instead.
type Event struct {
	ID   string
	Seq  uint64
	Type string
	Data []byte
	// Span is the poll that produced the event; sends are traced under it.
	Span trace.SpanContext
}

const (
	DefaultRing   = 128
	subscriberBuf = 32
)

type Broker struct {
	epoch string
	ring  int
	// Now is the clock heartbeats report: the replay's virtual clock when
	// replaying. Set it before serving.
	Now func() time.Time

	mu     sync.Mutex
	topics map[string]*topic

	clients metric.Int64UpDownCounter
	events  metric.Int64Counter
	dropped metric.Int64Counter
}

type topic struct {
	seq      uint64
	ring     []Event
	snapshot *Event // full current view, carrying the id of the latest event
	subs     map[*Sub]struct{}
}

// Sub is one connected client. C is closed when the broker drops the client
// for falling behind; it should reconnect with Last-Event-ID.
type Sub struct {
	C     chan Event
	topic string
}

func NewBroker(ring int) *Broker {
	if ring <= 0 {
		ring = DefaultRing
	}
	m := otel.Meter("github.com/pronei/caltrip/services/live/sse")
	clients, _ := m.Int64UpDownCounter("live.sse.clients", metric.WithDescription("Connected SSE clients"))
	events, _ := m.Int64Counter("live.sse.events", metric.WithDescription("Events published, by type"))
	dropped, _ := m.Int64Counter("live.sse.dropped", metric.WithDescription("Clients dropped for falling behind"))
	return &Broker{
		epoch:   strconv.FormatInt(time.Now().UnixNano(), 36),
		ring:    ring,
		Now:     time.Now,
		topics:  map[string]*topic{},
		clients: clients, events: events, dropped: dropped,
	}
}

func (b *Broker) topic(name string) *topic {
	t := b.topics[name]
	if t == nil {
		t = &topic{subs: map[*Sub]struct{}{}}
		b.topics[name] = t
	}
	return t
}

// Publish appends an event to a topic, records the topic's new full view
// (sent to clients that connect or cannot resume) and delivers the event to
// every subscriber.
func (b *Broker) Publish(name, typ string, data, snapshot []byte, span trace.SpanContext) Event {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.topic(name)
	t.seq++
	ev := Event{ID: b.epoch + "-" + strconv.FormatUint(t.seq, 10), Seq: t.seq, Type: typ, Data: data, Span: span}
	t.ring = append(t.ring, ev)
	if len(t.ring) > b.ring {
		t.ring = t.ring[len(t.ring)-b.ring:]
	}
	t.snapshot = &Event{ID: ev.ID, Seq: ev.Seq, Type: "snapshot", Data: snapshot, Span: span}
	b.events.Add(context.Background(), 1, metric.WithAttributes(attribute.String("type", typ)))
	for s := range t.subs {
		select {
		case s.C <- ev:
		default:
			b.drop(t, s)
		}
	}
	return ev
}

func (b *Broker) drop(t *topic, s *Sub) {
	delete(t.subs, s)
	close(s.C)
	b.clients.Add(context.Background(), -1)
	b.dropped.Add(context.Background(), 1)
}

// Subscribe registers a client and returns what it must be sent first: the
// events after lastEventID when they are still in the ring, otherwise the
// current snapshot (nothing if the topic has never been published).
func (b *Broker) Subscribe(name, lastEventID string) (*Sub, []Event) {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.topic(name)
	s := &Sub{C: make(chan Event, subscriberBuf), topic: name}
	t.subs[s] = struct{}{}
	b.clients.Add(context.Background(), 1)
	return s, b.backlog(t, lastEventID)
}

func (b *Broker) backlog(t *topic, lastEventID string) []Event {
	if seq, ok := b.parseID(lastEventID); ok && seq <= t.seq {
		if seq == t.seq {
			return nil
		}
		if len(t.ring) > 0 && t.ring[0].Seq <= seq+1 {
			i := int(seq + 1 - t.ring[0].Seq)
			return append([]Event(nil), t.ring[i:]...)
		}
	}
	if t.snapshot != nil {
		return []Event{*t.snapshot}
	}
	return nil
}

func (b *Broker) parseID(id string) (uint64, bool) {
	epoch, seq, ok := strings.Cut(id, "-")
	if !ok || epoch != b.epoch {
		return 0, false
	}
	n, err := strconv.ParseUint(seq, 10, 64)
	return n, err == nil
}

func (b *Broker) Unsubscribe(s *Sub) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if t := b.topics[s.topic]; t != nil {
		if _, ok := t.subs[s]; ok {
			delete(t.subs, s)
			close(s.C)
			b.clients.Add(context.Background(), -1)
		}
	}
}

// Snapshot returns the current full view of a topic.
func (b *Broker) Snapshot(name string) (Event, bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if t := b.topics[name]; t != nil && t.snapshot != nil {
		return *t.snapshot, true
	}
	return Event{}, false
}

// Clients is the number of connected subscribers across topics.
func (b *Broker) Clients() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	n := 0
	for _, t := range b.topics {
		n += len(t.subs)
	}
	return n
}
