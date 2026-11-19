// Package server runs the poll → validate → merge → publish loop and serves
// the HTTP API around it.
package server

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/metric"
	"go.opentelemetry.io/otel/trace"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

var tracer = otel.Tracer("github.com/pronei/caltrip/services/live/server")

type Poller struct {
	sched  *schedule.Schedule
	source feed.Source
	replay bool
	every  Intervals
	now    func() time.Time
	tick   func(time.Duration) (<-chan time.Time, func())
	broker *sse.Broker
	log    *slog.Logger

	polls metric.Int64Counter

	mu      sync.Mutex
	feeds   map[feed.Kind]*feedState
	state   *merge.State
	lastNow time.Time

	// Set from inside Fetch, which runs under mu: atomic, not mu.
	rateLimit atomic.Int64
}

type feedState struct {
	good     *merge.Feed
	lastPoll time.Time
	lastErr  string
	polls    int
	rejected int
}

type Options struct {
	Schedule *schedule.Schedule
	Source   feed.Source
	Replay   bool // values are labelled illustrative and source "replay"
	// How often Run polls each feed; staleness is judged against it. Nil:
	// DefaultIntervals.
	Every Intervals
	Now   func() time.Time
	// NewTicker starts a ticker for Run and returns its channel and stop
	// function. Nil: time.NewTicker. Tests pass their own to drive Run's
	// schedule by hand.
	NewTicker func(time.Duration) (<-chan time.Time, func())
	Broker    *sse.Broker
	Log       *slog.Logger
}

func wallTicker(d time.Duration) (<-chan time.Time, func()) {
	t := time.NewTicker(d)
	return t.C, t.Stop
}

func NewPoller(o Options) *Poller {
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Log == nil {
		o.Log = slog.Default()
	}
	if o.Every == nil {
		o.Every = DefaultIntervals()
	}
	if o.NewTicker == nil {
		o.NewTicker = wallTicker
	}
	p := &Poller{
		sched: o.Schedule, source: o.Source, replay: o.Replay, every: o.Every, now: o.Now, tick: o.NewTicker, broker: o.Broker, log: o.Log,
		feeds: map[feed.Kind]*feedState{},
	}
	p.rateLimit.Store(-1)
	for _, k := range feed.Kinds {
		p.feeds[k] = &feedState{}
	}
	m := otel.Meter("github.com/pronei/caltrip/services/live/server")
	p.polls, _ = m.Int64Counter("live.feed.polls", metric.WithDescription("Feed polls by result: ok, rejected, error"))
	age, _ := m.Float64ObservableGauge("live.feed.age", metric.WithUnit("s"),
		metric.WithDescription("Seconds since the last good copy of each feed was published by 511; page above 90"))
	stale, _ := m.Int64ObservableGauge("live.feed.stale", metric.WithDescription("1 when a feed is stale (older than 90 s or last poll rejected)"))
	quota, _ := m.Int64ObservableGauge("live.511.ratelimit.remaining", metric.WithDescription("RateLimit-Remaining from the last 511 response"))
	m.RegisterCallback(func(_ context.Context, o metric.Observer) error {
		p.mu.Lock()
		defer p.mu.Unlock()
		now := p.now()
		for k, f := range p.feeds {
			attrs := metric.WithAttributes(attribute.String("feed", string(k)))
			isStale := int64(1)
			if f.good != nil {
				o.ObserveFloat64(age, now.Sub(f.good.AsOf).Seconds(), attrs)
				if !f.good.Stale(now) {
					isStale = 0
				}
			}
			o.ObserveInt64(stale, isStale, attrs)
		}
		if n := p.rateLimit.Load(); n >= 0 {
			o.ObserveInt64(quota, n)
		}
		return nil
	}, age, stale, quota)
	return p
}

// SetRateLimitRemaining records 511's RateLimit-Remaining header. It is
// called during Poll, so it must not take mu.
func (p *Poller) SetRateLimitRemaining(n int) { p.rateLimit.Store(int64(n)) }

// Run polls each feed on its own interval (p.every) and re-merges every
// refresh in between, so statuses and staleness move with the clock even
// when 511 is quiet. Feeds that fall due together are fetched in one poll.
func (p *Poller) Run(ctx context.Context, refresh time.Duration) {
	due := make(chan feed.Kind)
	for _, k := range feed.Kinds {
		go func(k feed.Kind, every time.Duration) {
			c, stop := p.tick(every)
			defer stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-c:
					select {
					case due <- k:
					case <-ctx.Done():
						return
					}
				}
			}
		}(k, p.every[k])
	}
	re, stopRe := p.tick(refresh)
	defer stopRe()
	for {
		select {
		case <-ctx.Done():
			return
		case k := <-due:
			kinds := []feed.Kind{k}
			// Others that came due at the same moment join this poll.
		more:
			for {
				select {
				case k2 := <-due:
					kinds = append(kinds, k2)
				default:
					break more
				}
			}
			pctx, cancel := context.WithTimeout(ctx, min(p.every[k], time.Minute))
			p.Poll(pctx, kinds...)
			cancel()
		case <-re:
			p.Refresh(ctx)
		}
	}
}

// Poll fetches the given feeds (every feed when none are given), then
// validates, merges and publishes. Feeds not fetched keep their last copy.
// Fetching happens outside mu so /healthz and metrics never wait on 511.
func (p *Poller) Poll(ctx context.Context, kinds ...feed.Kind) {
	if len(kinds) == 0 {
		kinds = feed.Kinds
	}
	ctx, span := tracer.Start(ctx, "poll", trace.WithNewRoot(), trace.WithAttributes(attribute.Bool("replay", p.replay)))
	defer span.End()
	type fetched struct {
		b   []byte
		err error
	}
	got := map[feed.Kind]fetched{}
	for _, k := range kinds {
		fctx, fspan := tracer.Start(ctx, "fetch "+string(k), trace.WithAttributes(attribute.String("feed", string(k))))
		b, err := p.source.Fetch(fctx, k)
		fspan.SetAttributes(attribute.Int("feed.bytes", len(b)))
		if err != nil {
			fspan.RecordError(err)
			fspan.SetStatus(codes.Error, err.Error())
		}
		fspan.End()
		got[k] = fetched{b, err}
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.resetIfClockWentBack()
	for _, k := range kinds {
		p.accept(ctx, k, got[k].b, got[k].err, now)
	}
	p.mergeAndPublish(ctx, now)
}

// Refresh re-merges the feeds already held against the current time.
func (p *Poller) Refresh(ctx context.Context) {
	ctx, span := tracer.Start(ctx, "refresh", trace.WithNewRoot())
	defer span.End()
	p.mu.Lock()
	defer p.mu.Unlock()
	p.mergeAndPublish(ctx, p.resetIfClockWentBack())
}

// resetIfClockWentBack handles a replay looping to its first recording:
// held feeds would fail the regression check and diffs would run backwards,
// so everything restarts and every topic gets a fresh snapshot.
func (p *Poller) resetIfClockWentBack() time.Time {
	now := p.now()
	if now.Before(p.lastNow) {
		p.log.Info("clock went back; resetting feeds", "from", p.lastNow, "to", now)
		for _, k := range feed.Kinds {
			p.feeds[k].good = nil
		}
		p.state = nil
	}
	p.lastNow = now
	return now
}

// accept validates one fetched feed and keeps it, or keeps the last good
// copy marked rejected. Called with mu held.
func (p *Poller) accept(ctx context.Context, k feed.Kind, b []byte, fetchErr error, now time.Time) {
	ctx, span := tracer.Start(ctx, "validate "+string(k), trace.WithAttributes(attribute.String("feed", string(k))))
	defer span.End()
	f := p.feeds[k]
	f.lastPoll, f.polls = now, f.polls+1

	fail := func(result string, err error) {
		f.lastErr = err.Error()
		if f.good != nil {
			f.good.Rejected = true
		}
		span.RecordError(err)
		span.SetStatus(codes.Error, err.Error())
		p.polls.Add(ctx, 1, metric.WithAttributes(attribute.String("feed", string(k)), attribute.String("result", result)))
		p.log.Warn("feed "+result, "feed", k, "err", err)
	}

	if fetchErr != nil {
		fail("error", fetchErr)
		return
	}
	msg, err := feed.Decode(b)
	if err != nil {
		f.rejected++
		fail("rejected", err)
		return
	}
	var lastGood time.Time
	if f.good != nil {
		lastGood = f.good.AsOf
	}
	rep, err := feed.Validate(msg, k, tripLookup{p.sched}, now, lastGood)
	span.SetAttributes(attribute.Int("feed.entities", rep.Entities), attribute.Int("feed.dropped", rep.Dropped))
	if err != nil {
		f.rejected++
		fail("rejected", err)
		return
	}
	if len(rep.UnknownTrips) > 0 {
		p.log.Info("dropped entities with unknown trips", "feed", k, "trips", rep.UnknownTrips)
	}
	f.good = &merge.Feed{Msg: msg, AsOf: rep.Timestamp, Every: p.every[k]}
	f.lastErr = ""
	p.polls.Add(ctx, 1, metric.WithAttributes(attribute.String("feed", string(k)), attribute.String("result", "ok")))
}

// VehiclesTopic is the broker topic of /sse/vehicles; AlertsTopic of
// /sse/alerts.
const (
	VehiclesTopic = "vehicles"
	AlertsTopic   = "alerts"
)

type tripLookup struct{ s *schedule.Schedule }

func (t tripLookup) KnownTrip(id string) bool { _, ok := t.s.TrainByTrip(id); return ok }

func (p *Poller) mergeAndPublish(ctx context.Context, now time.Time) {
	_, mspan := tracer.Start(ctx, "merge")
	in := merge.Input{Now: now, Replay: p.replay}
	if f := p.feeds[feed.TripUpdates].good; f != nil {
		in.Trips = f
	}
	if f := p.feeds[feed.VehiclePositions].good; f != nil {
		in.Vehicles = f
	}
	if f := p.feeds[feed.ServiceAlerts].good; f != nil {
		in.Alerts = f
	}
	next := merge.Merge(p.sched, in)
	mspan.SetAttributes(attribute.Bool("stale", next.Stale), attribute.Int("positions", len(next.Positions)), attribute.Int("alerts", len(next.Alerts)))
	mspan.End()

	ctx, pspan := tracer.Start(ctx, "publish")
	defer pspan.End()
	sc := pspan.SpanContext()
	prev := p.state
	published := 0
	for id, v := range next.Stations {
		var old *merge.StationView
		if prev != nil {
			old = prev.Stations[id]
		}
		if ev, ok := merge.DiffStation(old, v); ok {
			p.broker.Publish("station/"+id, ev.Type, mustJSON(ev.Data), mustJSON(v), sc)
			published++
		}
	}
	for n, v := range next.Trips {
		var old *merge.TripView
		if prev != nil {
			old = prev.Trips[n]
		}
		if ev, ok := merge.DiffTrip(old, v); ok {
			p.broker.Publish("trip/"+n, ev.Type, mustJSON(ev.Data), mustJSON(v), sc)
			published++
		}
	}
	var oldVehicles *merge.VehiclesView
	if prev != nil {
		oldVehicles = prev.Vehicles
	}
	if ev, ok := merge.DiffVehicles(oldVehicles, next.Vehicles); ok {
		p.broker.Publish(VehiclesTopic, ev.Type, mustJSON(ev.Data), mustJSON(next.Vehicles), sc)
		published++
	}
	var oldLine *merge.AlertsView
	if prev != nil {
		oldLine = prev.Line
	}
	if ev, ok := merge.DiffAlerts(oldLine, next.Line); ok {
		p.broker.Publish(AlertsTopic, ev.Type, mustJSON(ev.Data), mustJSON(next.Line), sc)
		published++
	}
	pspan.SetAttributes(attribute.Int("events", published))
	p.state = next
}

func mustJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

// FeedHealth is one feed's line in /healthz.
type FeedHealth struct {
	// How often the feed is polled; it is stale once a poll is 90 s overdue.
	EverySeconds float64    `json:"everySeconds"`
	AsOf         *time.Time `json:"asOf"`
	AgeSeconds   *float64   `json:"ageSeconds"`
	Stale        bool       `json:"stale"`
	LastPoll     *time.Time `json:"lastPoll"`
	LastError    string     `json:"lastError,omitempty"`
	Polls        int        `json:"polls"`
	Rejected     int        `json:"rejected"`
}

// KeyHealth is one authorized 511 key's masked budget line. A key is named
// only by its index in TRANSIT_511_API_KEYS; its value is never reported.
type KeyHealth struct {
	Index             int `json:"index"`
	UsedThisHour      int `json:"usedThisHour"`
	RemainingThisHour int `json:"remainingThisHour"`
	// FailuresInARow counts 511's refusals of this key (401, 403, 429); Retired
	// is set once that passes the threshold and the key is out of rotation.
	FailuresInARow int  `json:"failuresInARow,omitempty"`
	Retired        bool `json:"retired,omitempty"`
}

type Health struct {
	Status             string                `json:"status"` // ok | degraded
	RequestsPerHour    float64               `json:"requestsPerHour"`
	Source             string                `json:"source"`
	Now                time.Time             `json:"now"`
	ScheduleVersion    string                `json:"scheduleVersion"`
	Feeds              map[string]FeedHealth `json:"feeds"`
	Clients            int                   `json:"clients"`
	RateLimitRemaining *int                  `json:"rateLimitRemaining,omitempty"`
	// Keys is the number of authorized keys; KeyBudget is each one's masked
	// hourly usage. Absent in replay mode (no keys).
	Keys      int         `json:"keys,omitempty"`
	KeyBudget []KeyHealth `json:"keyBudget,omitempty"`
}

func (p *Poller) Health() Health {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	h := Health{Status: "ok", Source: "511", Now: now.UTC(), ScheduleVersion: p.sched.FeedVersion, Feeds: map[string]FeedHealth{}, Clients: p.broker.Clients(),
		RequestsPerHour: p.every.RequestsPerHour()}
	if p.replay {
		h.Source = "replay"
	}
	if n := int(p.rateLimit.Load()); n >= 0 {
		h.RateLimitRemaining = &n
	}
	// The source reports per-key budget only when it polls through a key pool
	// (the live HTTP source); a replay has no keys.
	if ks, ok := p.source.(interface{ KeyStats() []feed.KeyStat }); ok {
		stats := ks.KeyStats()
		h.Keys = len(stats)
		for _, s := range stats {
			h.KeyBudget = append(h.KeyBudget, KeyHealth{Index: s.Index, UsedThisHour: s.Used, RemainingThisHour: s.Remaining, FailuresInARow: s.Failures, Retired: s.Retired})
		}
	}
	for k, f := range p.feeds {
		fh := FeedHealth{EverySeconds: p.every[k].Seconds(), Stale: true, LastError: f.lastErr, Polls: f.polls, Rejected: f.rejected}
		if !f.lastPoll.IsZero() {
			t := f.lastPoll.UTC()
			fh.LastPoll = &t
		}
		if f.good != nil {
			t := f.good.AsOf.UTC()
			age := now.Sub(f.good.AsOf).Seconds()
			fh.AsOf, fh.AgeSeconds = &t, &age
			fh.Stale = f.good.Stale(now)
		}
		if fh.Stale {
			h.Status = "degraded"
		}
		h.Feeds[string(k)] = fh
	}
	return h
}
