// Package server runs the poll → validate → merge → publish loop and serves
// the HTTP API around it.
package server

import (
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"sync"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/metric"
	"go.opentelemetry.io/otel/trace"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/netview"
	"github.com/pronei/caltrip/services/live/internal/reminders"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
	"github.com/pronei/caltrip/services/live/internal/traffic"
)

var tracer = otel.Tracer("github.com/pronei/caltrip/services/live/server")

type Poller struct {
	sched     *schedule.Schedule
	source    feed.Source
	replay    bool
	base      Intervals // as configured, before fitting to the quota
	kinds     []feed.Kind
	now       func() time.Time
	tick      func(time.Duration) (<-chan time.Time, func())
	broker    *sse.Broker
	log       *slog.Logger
	net       *netview.Builder
	positions map[string]string
	notes     map[string]string
	refit     chan struct{} // Run restarts its tickers when the intervals change
	history   *history.Keeper
	reminders *reminders.Service

	polls metric.Int64Counter

	mu      sync.Mutex
	every   Intervals // base fitted to the quota; 0 is off
	feeds   map[feed.Kind]*feedState
	state   *merge.State
	netView *netview.NetworkView
	conns   map[string]*netview.ConnectionsView
	lastNow time.Time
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
	// DefaultIntervals. A feed at 0 is never polled.
	Every Intervals
	// Quota fits Every inside this many 511 requests an hour (FitQuota); 0 is
	// no limit. Refit changes it while running.
	Quota int
	// Network, when the network file loaded, builds the network and
	// connections views from the regional and BART feeds, which are polled
	// only then. Positions and Notes are per system (netview.Input).
	Network   *netview.Builder
	Positions map[string]string
	Notes     map[string]string
	Now       func() time.Time
	// NewTicker starts a ticker for Run and returns its channel and stop
	// function. Nil: time.NewTicker. Tests pass their own to drive Run's
	// schedule by hand.
	NewTicker func(time.Duration) (<-chan time.Time, func())
	Broker    *sse.Broker
	Log       *slog.Logger
	// History, when set, is handed every merge's trip views and records how
	// each Caltrain train ran (internal/history). It never waits on its store.
	History *history.Keeper
	// Reminders, when set, is handed every merged state, so a reminder follows
	// the live time (internal/reminders). It costs no request.
	Reminders *reminders.Service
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
		sched: o.Schedule, source: o.Source, replay: o.Replay, base: o.Every, now: o.Now, tick: o.NewTicker, broker: o.Broker, log: o.Log,
		net: o.Network, positions: o.Positions, notes: o.Notes, refit: make(chan struct{}, 1), history: o.History, reminders: o.Reminders,
		feeds: map[feed.Kind]*feedState{},
	}
	p.kinds = append([]feed.Kind{}, feed.Kinds...)
	if p.net != nil {
		p.kinds = append(p.kinds, feed.NetworkKinds...)
	}
	// Only the feeds this poller reads count toward the budget.
	p.base = Intervals{}
	for _, k := range p.kinds {
		p.base[k] = o.Every[k]
	}
	p.every, _ = p.base.FitQuota(o.Quota)
	for _, k := range p.kinds {
		p.feeds[k] = &feedState{}
	}
	m := otel.Meter("github.com/pronei/caltrip/services/live/server")
	p.polls, _ = m.Int64Counter("live.feed.polls", metric.WithDescription("Feed polls by result: ok, rejected, error"))
	age, _ := m.Float64ObservableGauge("live.feed.age", metric.WithUnit("s"),
		metric.WithDescription("Seconds since the last good copy of each feed was published by 511; page above 90"))
	stale, _ := m.Int64ObservableGauge("live.feed.stale", metric.WithDescription("1 when a feed is stale (older than 90 s or last poll rejected)"))
	m.RegisterCallback(func(_ context.Context, o metric.Observer) error {
		p.mu.Lock()
		defer p.mu.Unlock()
		now := p.now()
		for k, f := range p.feeds {
			if p.every[k] <= 0 {
				continue // switched off
			}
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
		return nil
	}, age, stale)
	return p
}

// History is the history keeper, or nil.
func (p *Poller) History() *history.Keeper { return p.history }

// Reminders is the reminders service, or nil.
func (p *Poller) Reminders() *reminders.Service { return p.reminders }

// HasNetwork is whether the network and connections views are built.
func (p *Poller) HasNetwork() bool { return p.net != nil }

// Refit fits the configured intervals to a new hourly quota (#154): when a
// key retires or rests, or comes back. Run picks the new intervals up at once.
// It must not be called with mu held.
func (p *Poller) Refit(quota int) {
	p.mu.Lock()
	old := p.every.RequestsPerHour()
	fitted, _ := p.base.FitQuota(quota)
	if sameIntervals(fitted, p.every) {
		p.mu.Unlock()
		return // nothing changed: the tickers keep their phase
	}
	p.every = fitted
	for k, f := range p.feeds {
		if f.good != nil {
			f.good.Every = p.every[k]
		}
	}
	now := p.every.RequestsPerHour()
	p.mu.Unlock()
	p.log.Warn("poll intervals re-fitted to the usable keys", "quotaPerHour", quota, "requestsPerHourBefore", int(math.Round(old)), "requestsPerHour", int(math.Round(now)))
	select {
	case p.refit <- struct{}{}:
	default: // a restart is already pending
	}
}

func sameIntervals(a, b Intervals) bool {
	if len(a) != len(b) {
		return false
	}
	for k, d := range a {
		if e, ok := b[k]; !ok || e != d {
			return false
		}
	}
	return true
}

func (p *Poller) intervals() Intervals {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := Intervals{}
	for k, d := range p.every {
		out[k] = d
	}
	return out
}

// active are the kinds polled now: configured and not switched off.
func (p *Poller) active(every Intervals) []feed.Kind {
	var out []feed.Kind
	for _, k := range p.kinds {
		if every[k] > 0 {
			out = append(out, k)
		}
	}
	return out
}

// Run polls each feed on its own interval (p.every; a feed at 0 never) and
// re-merges every refresh in between, so statuses and staleness move with the
// clock even when 511 is quiet. Feeds that fall due together are fetched in
// one poll. When Refit changes the intervals, the tickers restart.
func (p *Poller) Run(ctx context.Context, refresh time.Duration) {
	re, stopRe := p.tick(refresh)
	defer stopRe()
	for p.runTickers(ctx, re) {
	}
}

// runTickers polls on the current intervals until ctx ends (false) or they
// change (true).
func (p *Poller) runTickers(ctx context.Context, re <-chan time.Time) bool {
	every := p.intervals()
	tctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	defer func() { cancel(); wg.Wait() }()
	due := make(chan feed.Kind)
	for _, k := range p.active(every) {
		wg.Add(1)
		go func(k feed.Kind, every time.Duration) {
			defer wg.Done()
			c, stop := p.tick(every)
			defer stop()
			for {
				select {
				case <-tctx.Done():
					return
				case <-c:
					select {
					case due <- k:
					case <-tctx.Done():
						return
					}
				}
			}
		}(k, every[k])
	}
	for {
		select {
		case <-ctx.Done():
			return false
		case <-p.refit:
			return true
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
			pctx, cancelPoll := context.WithTimeout(ctx, min(every[k], time.Minute))
			p.Poll(pctx, kinds...)
			cancelPoll()
		case <-re:
			p.Refresh(ctx)
		}
	}
}

// Poll fetches the given feeds (every feed that is on when none are given),
// then validates, merges and publishes. Feeds not fetched keep their last
// copy. Fetching happens outside mu so /healthz and metrics never wait on 511.
func (p *Poller) Poll(ctx context.Context, kinds ...feed.Kind) {
	if len(kinds) == 0 {
		kinds = p.active(p.intervals())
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
		for _, f := range p.feeds {
			f.good = nil
		}
		p.state, p.netView, p.conns = nil, nil, nil
		if p.net != nil {
			p.net.Reset()
		}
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
	if f == nil {
		return // not a feed this poller reads
	}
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
	if p.net != nil && (k == feed.RegionalTripUpdates || k == feed.RegionalVehiclePositions) {
		// Only the systems drawn are kept: the rest of the Bay's buses go now.
		kept, dropped := p.net.Trim(k, msg)
		span.SetAttributes(attribute.Int("feed.kept", kept), attribute.Int("feed.trimmed", dropped))
	}
	f.good = &merge.Feed{Msg: msg, AsOf: rep.Timestamp, Every: p.every[k]}
	f.lastErr = ""
	p.polls.Add(ctx, 1, metric.WithAttributes(attribute.String("feed", string(k)), attribute.String("result", "ok")))
}

// VehiclesTopic is the broker topic of /sse/vehicles; AlertsTopic of
// /sse/alerts; NetworkTopic of /sse/network. Connections are
// "connections/<station>".
const (
	VehiclesTopic = "vehicles"
	AlertsTopic   = "alerts"
	NetworkTopic  = "network"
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
	if in.Trips != nil {
		// Each new trip-updates copy is handed to the history: in memory, no I/O.
		p.history.Observe(next.AsOf, next.Trips)
	}
	p.reminders.Observe(next)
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
	if p.net != nil {
		published += p.publishNetwork(next, now, sc)
	}
	pspan.SetAttributes(attribute.Int("events", published))
	p.state = next
}

// systemIntervals is how often each system's feed is fetched now: Caltrain's
// positions, BART's own feed, and for the others the regional positions or
// trip updates, whichever their row reads. 0 when switched off. Called with
// mu held.
func (p *Poller) systemIntervals() map[string]time.Duration {
	out := map[string]time.Duration{"caltrain": p.every[feed.VehiclePositions], "bart": p.every[feed.BARTTripUpdates]}
	for sys, pos := range p.positions {
		switch {
		case sys == "caltrain" || sys == "bart":
		case pos == netview.PositionsReported:
			out[sys] = p.every[feed.RegionalVehiclePositions]
		default:
			out[sys] = p.every[feed.RegionalTripUpdates]
		}
	}
	return out
}

// publishNetwork builds the network and connections views and publishes what
// changed. Called with mu held.
func (p *Poller) publishNetwork(caltrain *merge.State, now time.Time, sc trace.SpanContext) int {
	good := func(k feed.Kind) *merge.Feed {
		if f := p.feeds[k]; f != nil {
			return f.good
		}
		return nil
	}
	in := netview.Input{Now: now, Replay: p.replay, Caltrain: caltrain,
		RegionalTrips: good(feed.RegionalTripUpdates), RegionalVehicles: good(feed.RegionalVehiclePositions), BARTTrips: good(feed.BARTTripUpdates),
		Every: p.every[feed.VehiclePositions], Intervals: p.systemIntervals(), Positions: p.positions, Notes: p.notes}
	published := 0
	nv := p.net.Network(in)
	if ev, ok := netview.DiffNetwork(p.netView, nv); ok {
		p.broker.Publish(NetworkTopic, ev.Type, mustJSON(ev.Data), mustJSON(nv), sc)
		published++
	}
	p.netView = nv
	conns := p.net.Connections(in)
	// Every schedule station has a view: one the network file doesn't list (Stanford) connects to nothing.
	for _, st := range p.sched.Stations {
		if conns[st.ID] == nil {
			conns[st.ID] = &netview.ConnectionsView{Header: nv.Header, Station: st.ID, Systems: []netview.ConnectionSystem{}}
		}
	}
	for id, v := range conns {
		if ev, ok := netview.DiffConnections(p.conns[id], v); ok {
			p.broker.Publish("connections/"+id, ev.Type, mustJSON(ev.Data), mustJSON(v), sc)
			published++
		}
	}
	p.conns = conns
	return published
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
	// Off is set (and EverySeconds 0) when the budget switched it off.
	EverySeconds float64    `json:"everySeconds"`
	Off          bool       `json:"off,omitempty"`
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
	// RestingUntil is set while the key sits out a 429 (ten minutes).
	RestingUntil *time.Time `json:"restingUntil,omitempty"`
}

type Health struct {
	// ok | degraded (a feed is stale) | down (every 511 key retired; HTTP 503)
	Status          string                `json:"status"`
	RequestsPerHour float64               `json:"requestsPerHour"`
	Source          string                `json:"source"`
	Now             time.Time             `json:"now"`
	ScheduleVersion string                `json:"scheduleVersion"`
	Network         bool                  `json:"network"` // the network file loaded: /now/network and /now/connections answer
	Feeds           map[string]FeedHealth `json:"feeds"`
	Clients         int                   `json:"clients"`
	// Keys is the number of authorized keys; KeyBudget is each one's masked
	// hourly usage. Absent in replay mode (no keys).
	Keys      int         `json:"keys,omitempty"`
	KeyBudget []KeyHealth `json:"keyBudget,omitempty"`
	// Traffic is the traffic layer's refresh: on or off, the file's age, the
	// day's tile spend against its cap. Never the key or a URL.
	Traffic *traffic.Health `json:"traffic,omitempty"`
	// History is whether Caltrain's runs are being kept, and how the store is
	// doing. Never a key, a URL or a signature.
	History *history.Health `json:"history,omitempty"`
	// Push is whether reminders are on and kept, and how many. Never an
	// endpoint or a key.
	Push *reminders.Health `json:"push,omitempty"`
}

func (p *Poller) Health() Health {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	h := Health{Status: "ok", Source: "511", Now: now.UTC(), ScheduleVersion: p.sched.FeedVersion, Feeds: map[string]FeedHealth{}, Clients: p.broker.Clients(),
		RequestsPerHour: p.every.RequestsPerHour(), Network: p.net != nil}
	if p.replay {
		h.Source = "replay"
	}
	down := false
	// The source reports per-key budget only when it polls through a key pool
	// (the live HTTP source); a replay has no keys.
	if ks, ok := p.source.(interface{ KeyStats() []feed.KeyStat }); ok {
		stats := ks.KeyStats()
		h.Keys = len(stats)
		retired := 0
		for _, s := range stats {
			h.KeyBudget = append(h.KeyBudget, KeyHealth{Index: s.Index, UsedThisHour: s.Used, RemainingThisHour: s.Remaining, FailuresInARow: s.Failures, Retired: s.Retired, RestingUntil: s.RestingUntil})
			if s.Retired {
				retired++
			}
		}
		// #154: with every key retired nothing will be fetched until a restart.
		if len(stats) > 0 && retired == len(stats) && !p.replay {
			down = true
		}
	}
	for k, f := range p.feeds {
		fh := FeedHealth{EverySeconds: p.every[k].Seconds(), Off: p.every[k] <= 0, Stale: true, LastError: f.lastErr, Polls: f.polls, Rejected: f.rejected}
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
		if fh.Stale && !fh.Off {
			h.Status = "degraded"
		}
		h.Feeds[string(k)] = fh
	}
	if down {
		h.Status = "down"
	}
	if p.history != nil {
		hh := p.history.Health()
		h.History = &hh
	}
	if p.reminders != nil {
		ph := p.reminders.Health()
		h.Push = &ph
	}
	return h
}
