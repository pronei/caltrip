package reminders

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"sync"
	"time"

	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

const (
	// Every is how often due reminders are looked for, and how soon a failed
	// read or write of the store is tried again.
	Every = 15 * time.Second
	// writeAfter is how long a change waits before it is written, so a burst is
	// one write.
	writeAfter = 2 * time.Second
	// Object is where the reminders are kept in the store.
	Object = "push/reminders.json"
	// storeTimeout bounds one read or write; flushTimeout the last write on
	// shutdown, which cmd/live waits for within its own 4 s.
	storeTimeout = 20 * time.Second
	flushTimeout = 3 * time.Second
	// atOnce is how many messages are sent at the same time.
	atOnce = 8
	// linger is how long past its departure a message is still worth
	// delivering.
	linger = 2 * time.Minute
	// cancelLead is how early a cancelled trip is told, for a shorter lead.
	cancelLead = 60 * time.Minute
	// lastCall is how long before a reminder expires it rings for a departure
	// so late that its own time would come after that.
	lastCall = time.Minute
	// refusals is how many times a push service may refuse a message (a 4xx
	// that isn't about the subscription, our key or the rate) before it is
	// dropped.
	refusals = 3
	day      = 24 * time.Hour
)

// A departure's time comes from the operator's real-time feed or the
// timetable.
const (
	BasisLive      = "live"
	BasisTimetable = "timetable"
)

// Options configures a Service.
type Options struct {
	Operators map[string]Operator
	// Push sends the messages. Nil: push is off, and Why says so in /healthz.
	Push *webpush.Sender
	Why  string
	// Store keeps the reminders over a restart. Nil: they are in memory only,
	// and StoreWhy says so in /healthz.
	Store    history.Store
	StoreWhy string
	// Hosts are push services allowed besides the browsers' own (ParseHosts).
	Hosts []string
	// Now is the poller's clock: a replay's own.
	Now    func() time.Time
	Replay bool // every message says it is a replayed recording
	Log    *slog.Logger
}

// Service holds the pending reminders. Every method is safe to call from any
// goroutine, and only Run and Tick wait on the store or a push service.
type Service struct {
	o     Options
	hosts []string
	// changed wakes Run after a change to what is stored.
	changed chan struct{}

	mu      sync.Mutex
	pending map[string]*Reminder
	// daily counts what each client address has set, by its hash: in memory
	// only, for a day.
	daily map[string]dayCount
	// ver counts changes; written is the one the store holds. loaded is set
	// once the store has been read: nothing is written before that.
	ver, written int
	loaded       bool
	// Reminders and endpoints removed before the store was read, so reading it
	// doesn't bring them back.
	goneIDs, goneEndpoints map[string]bool

	sent, dropped, sendFailures, storeFailures int
	sendErr, storeErr                          string
}

func New(o Options) *Service {
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Log == nil {
		o.Log = slog.Default()
	}
	return &Service{o: o, hosts: append(append([]string{}, pushHosts...), o.Hosts...), changed: make(chan struct{}, 1),
		pending: map[string]*Reminder{}, daily: map[string]dayCount{}, loaded: o.Store == nil, goneIDs: map[string]bool{}, goneEndpoints: map[string]bool{}}
}

// Observe hands the operators that follow the poller its latest state: in
// memory, no I/O. A nil Service does nothing.
func (s *Service) Observe(st *merge.State) {
	if s == nil {
		return
	}
	for _, op := range s.o.Operators {
		if f, ok := op.(interface{ Observe(*merge.State) }); ok {
			f.Observe(st)
		}
	}
}

// PublicKey is the key browsers subscribe with; false when push is off.
func (s *Service) PublicKey() (string, bool) {
	if s == nil || s.o.Push == nil {
		return "", false
	}
	return s.o.Push.Keys.Public(), true
}

type dayCount struct {
	since time.Time // on the wall clock, which a replay's isn't
	n     int
}

// Request is the body of POST /reminders.
type Request struct {
	Subscription struct {
		Endpoint string `json:"endpoint"`
		Keys     struct {
			P256dh string `json:"p256dh"`
			Auth   string `json:"auth"`
		} `json:"keys"`
	} `json:"subscription"`
	Kind        string `json:"kind"`
	Operator    string `json:"operator"`
	Trip        string `json:"trip"`
	Stop        string `json:"stop"`
	ScheduledAt string `json:"scheduledAt"`
	LeadMinutes *int   `json:"leadMinutes"`
}

// Answer is the body of its reply.
type Answer struct {
	ID string `json:"id"`
	// FireAt is when it rings as things stand; a live time moves it.
	FireAt    time.Time `json:"fireAt"`
	Basis     string    `json:"basis"`
	ExpiresAt time.Time `json:"expiresAt"`
	// Illustrative is set in a replay: the times are a recording's.
	Illustrative bool `json:"illustrative,omitempty"`
}

// plan is when a reminder rings as things stand, and what it will say.
type plan struct {
	at     time.Time
	depart time.Time
	until  time.Time // no use sending it after this
	basis  string
	live   Live
	off    bool // cancelled, or not stopping there
	hold   bool // the trip has left: nothing to say
}

func (s *Service) plan(r *Reminder, now time.Time) plan {
	p := plan{depart: r.ScheduledAt, basis: BasisTimetable}
	if op := s.o.Operators[r.Operator]; op != nil {
		l, ok := op.Live(r.Trip, r.Stop, r.ScheduledAt)
		switch {
		case !ok:
		case l.Cancelled || l.Skipped:
			return plan{at: r.ScheduledAt.Add(-max(r.lead(), cancelLead)), depart: r.ScheduledAt, until: r.expiresAt(), basis: BasisLive, live: l, off: true}
		case l.ExpectedAt != nil:
			p.depart, p.basis, p.live = *l.ExpectedAt, BasisLive, l
		case !now.Before(r.ScheduledAt):
			p.hold = true // the feed says it has been and gone
		}
		// A feed that drops a stop before its time isn't believed: the
		// timetable's time stands.
	}
	p.at, p.until = p.depart.Add(-r.lead()), p.depart.Add(linger)
	// Reminders aren't kept past expiresAt, so one for a train later than that
	// rings just before it: early, with the right time, rather than never.
	if last := r.expiresAt().Add(-lastCall); p.at.After(last) {
		p.at = last
	}
	return p
}

// Put sets a reminder, or changes the lead of one already set (created is
// false then). client is a hash of the address it came from. Its error is a
// Code or a Limited.
func (s *Service) Put(q Request, client string) (a Answer, created bool, err error) {
	if _, on := s.PublicKey(); !on {
		return a, false, PushOff
	}
	at, terr := time.Parse(time.RFC3339, q.ScheduledAt)
	r := &Reminder{Kind: q.Kind, Operator: q.Operator, Trip: q.Trip, Stop: q.Stop, ScheduledAt: at,
		Endpoint: q.Subscription.Endpoint, P256dh: q.Subscription.Keys.P256dh, Auth: q.Subscription.Keys.Auth}
	if terr != nil || q.LeadMinutes == nil || r.Kind != KindDepart || r.Operator == "" || r.Trip == "" || r.Stop == "" ||
		!wellFormed(r.Endpoint) {
		return a, false, BadRequest
	}
	sub, serr := r.sub().Strict()
	if serr != nil {
		return a, false, BadRequest
	}
	r.P256dh, r.Auth = sub.P256dh, sub.Auth
	r.LeadMinutes = *q.LeadMinutes
	if !hostAllowed(r.Endpoint, s.hosts) {
		return a, false, EndpointHost
	}
	op := s.o.Operators[r.Operator]
	if op == nil {
		return a, false, BadOperator
	}
	if r.LeadMinutes < MinLead || r.LeadMinutes > MaxLead {
		return a, false, BadLead
	}
	now := s.o.Now()
	if at.After(now.Add(MaxAhead)) {
		return a, false, TooFar
	}
	if _, err := op.Resolve(r.Trip, r.Stop, at); err != nil {
		var c Code
		if !errors.As(err, &c) {
			c = Mismatch
		}
		return a, false, c
	}
	p := s.plan(r, now)
	switch {
	case p.off:
		return a, false, Cancelled
	case p.hold || !p.at.After(now):
		return a, false, Past
	}
	r.ID, r.CreatedAt, r.client = r.id(), now.UTC(), client
	wall := time.Now()

	s.mu.Lock()
	defer s.mu.Unlock()
	old := s.pending[r.ID]
	if old != nil {
		r.CreatedAt, r.client, r.refused = old.CreatedAt, old.client, old.refused
	}
	r.measure()
	// The list as it would be written, with r in it.
	size, same, theirs, next := len(`{"v":1,"reminders":[]}`)+r.bytes, 0, 0, time.Time{}
	for _, o := range s.pending {
		if o == old {
			continue
		}
		size += o.bytes
		if o.Endpoint == r.Endpoint {
			same++
		}
		if o.client == client {
			theirs++
			if next.IsZero() || o.expiresAt().Before(next) {
				next = o.expiresAt()
			}
		}
	}
	if old == nil {
		if same >= PerEndpoint {
			return a, false, TooMany
		}
		if theirs >= PerClient {
			return a, false, Limited{next.Sub(now)}
		}
		c := s.daily[client]
		if left := c.since.Add(day).Sub(wall); c.n >= DailyPerClient && left > 0 {
			return a, false, Limited{left}
		}
		if len(s.pending) >= Max {
			return a, false, Full
		}
	}
	if size > maxStored {
		return a, false, Full
	}
	if old == nil {
		s.count(client, wall)
	}
	s.pending[r.ID] = r
	delete(s.goneIDs, r.ID)
	s.touch()
	return Answer{ID: r.ID, FireAt: p.at.UTC(), Basis: p.basis, ExpiresAt: r.expiresAt().UTC(), Illustrative: s.o.Replay}, old == nil, nil
}

// count adds one to client's day, which starts with its first, and forgets
// the days that are over. Called with mu held.
func (s *Service) count(client string, now time.Time) {
	c, known := s.daily[client]
	if !known || now.Sub(c.since) >= day {
		for k, o := range s.daily {
			if now.Sub(o.since) >= day {
				delete(s.daily, k)
			}
		}
		c = dayCount{since: now}
	}
	c.n++
	s.daily[client] = c
}

// Delete removes a reminder, if there is one.
func (s *Service) Delete(id string) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	// Before the store is read it may hold this one. The bound keeps made-up
	// ids from growing the map.
	if !s.loaded && len(s.goneIDs) < Max && len(id) == 22 {
		s.goneIDs[id] = true
	}
	s.remove(id)
}

// remove is called with mu held.
func (s *Service) remove(id string) {
	if s.pending[id] == nil {
		return
	}
	delete(s.pending, id)
	if !s.loaded {
		s.goneIDs[id] = true
	}
	s.touch()
}

// touch marks a change to be written. Called with mu held.
func (s *Service) touch() {
	s.ver++
	select {
	case s.changed <- struct{}{}:
	default:
	}
}

// Run sends due reminders every 15 s, reads the store, and writes it about 2 s
// after a change. When ctx ends it writes once more and returns: end ctx once
// no request can change a reminder, and wait for Run before exiting.
func (s *Service) Run(ctx context.Context) {
	sender := make(chan struct{})
	go func() {
		defer close(sender)
		t := time.NewTicker(Every)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				s.Tick(ctx)
			}
		}
	}()
	s.load(ctx)
	retry := time.NewTicker(Every)
	defer retry.Stop()
	var due <-chan time.Time
	for {
		select {
		case <-ctx.Done():
			// Sends are cut short by ctx; what was sent is gone from the last write.
			<-sender
			c, cancel := context.WithTimeout(context.Background(), flushTimeout)
			s.Sync(c)
			cancel()
			return
		case <-s.changed:
			if due == nil {
				due = time.After(writeAfter)
			}
		case <-due:
			due = nil
			s.write(ctx)
		case <-retry.C:
			s.load(ctx)
			if due == nil {
				s.write(ctx)
			}
		}
	}
}

// Sync reads the store if it hasn't been read, then writes what changed.
func (s *Service) Sync(ctx context.Context) {
	s.load(ctx)
	s.write(ctx)
}

var errUnreadable = errors.New("reminders: " + Object + " isn't a list of reminders this version reads")

type object struct {
	V         int         `json:"v"`
	Reminders []*Reminder `json:"reminders"`
}

func (s *Service) load(ctx context.Context) {
	s.mu.Lock()
	loaded := s.loaded
	s.mu.Unlock()
	if loaded {
		return
	}
	c, cancel := context.WithTimeout(ctx, storeTimeout)
	defer cancel()
	b, err := s.o.Store.Get(c, Object)
	var o object
	switch {
	case errors.Is(err, history.ErrNotFound):
		err = nil
	case err == nil:
		if json.Unmarshal(b, &o) != nil || o.V != 1 {
			o, err = object{}, errUnreadable
		}
	}
	// What will never be readable must not stop reminders being kept: start
	// empty, and let the next write replace it.
	lost := errors.Is(err, errUnreadable) || errors.Is(err, history.ErrTooLarge)
	s.mu.Lock()
	defer s.mu.Unlock()
	if lost {
		s.storeFailures++
		s.loaded, s.storeErr = true, err.Error()
		clear(s.goneIDs)
		clear(s.goneEndpoints)
		s.o.Log.Error("reminders: the stored reminders can't be read and are lost; starting empty, and the next write replaces them", "err", err)
		return
	}
	if err != nil {
		s.storeFailures++
		s.storeErr = err.Error()
		s.o.Log.Warn("reminders: couldn't read the store; trying again", "err", err)
		return
	}
	bad, gone := 0, false
	for _, r := range o.Reminders {
		if r == nil || r.ID != r.id() || s.o.Operators[r.Operator] == nil || r.LeadMinutes < MinLead || r.LeadMinutes > MaxLead || r.sub().CheckKeys() != nil || !wellFormed(r.Endpoint) || !hostAllowed(r.Endpoint, s.hosts) {
			bad++
			continue
		}
		switch {
		case s.goneIDs[r.ID] || s.goneEndpoints[r.Endpoint]:
			gone = true
		case s.pending[r.ID] == nil:
			r.measure()
			s.pending[r.ID] = r
		}
	}
	if gone {
		s.touch() // the store still has what was removed
	}
	s.loaded, s.storeErr = true, ""
	clear(s.goneIDs)
	clear(s.goneEndpoints)
	if bad > 0 {
		s.o.Log.Warn("reminders: some stored reminders can't be used; dropped", "count", bad)
	}
	s.o.Log.Info("reminders: read from the store", "pending", len(s.pending))
}

func (s *Service) write(ctx context.Context) {
	s.mu.Lock()
	if s.o.Store == nil || !s.loaded || s.ver == s.written {
		s.mu.Unlock()
		return
	}
	ver := s.ver
	o := object{V: 1, Reminders: make([]*Reminder, 0, len(s.pending))}
	for _, r := range s.pending {
		o.Reminders = append(o.Reminders, r) // never changed once it is in pending
	}
	s.mu.Unlock()
	sort.Slice(o.Reminders, func(i, j int) bool { return o.Reminders[i].ID < o.Reminders[j].ID })
	b, err := encode(o)
	if err == nil {
		c, cancel := context.WithTimeout(ctx, storeTimeout)
		err = s.o.Store.Put(c, Object, b)
		cancel()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil {
		s.storeFailures++
		s.storeErr = err.Error()
		s.o.Log.Warn("reminders: write failed; trying again", "err", err)
		return
	}
	s.written, s.storeErr = ver, ""
}

type outcome struct {
	r      *Reminder // the one sent: Put may have set another under its ID since
	status int
	err    error
}

// due is r's plan, and whether to send it now. Called with mu held.
func (s *Service) due(r *Reminder, now time.Time) (plan, bool) {
	p := s.plan(r, now)
	return p, s.o.Push != nil && !p.hold && !now.Before(p.at) && now.Before(p.until)
}

// compose writes r's message as things stand; false when r has been removed or
// replaced, or is no longer due.
func (s *Service) compose(r *Reminder) (webpush.Message, bool) {
	now := s.o.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pending[r.ID] != r {
		return webpush.Message{}, false
	}
	p, ok := s.due(r, now)
	if !ok {
		return webpush.Message{}, false
	}
	n, err := s.o.Operators[r.Operator].Resolve(r.Trip, r.Stop, r.ScheduledAt)
	if err != nil {
		// A new timetable no longer has it, and no time is made up.
		s.dropped++
		s.remove(r.ID)
		s.o.Log.Warn("reminders: the timetable no longer has a reminder's departure; dropped", "operator", r.Operator)
		return webpush.Message{}, false
	}
	ttl := p.until.Sub(now)
	if p.off {
		ttl = max(linger, r.ScheduledAt.Add(linger).Sub(now))
	}
	return webpush.Message{Payload: message(r, n, p, now, s.o.Replay), TTL: ttl, Urgency: "high", Topic: r.ID}, true
}

// Tick drops what has expired and sends what is due. Run calls it every 15 s;
// it isn't for calling twice at once.
func (s *Service) Tick(ctx context.Context) {
	now := s.o.Now()
	var jobs []*Reminder
	s.mu.Lock()
	for id, r := range s.pending {
		if !now.Before(r.expiresAt()) {
			s.remove(id)
			continue
		}
		if _, ok := s.due(r, now); ok {
			jobs = append(jobs, r)
		}
	}
	s.mu.Unlock()
	if len(jobs) == 0 {
		return
	}

	var outcomes []*outcome
	slots := make(chan struct{}, atOnce)
	var wg sync.WaitGroup
	for _, r := range jobs {
		slots <- struct{}{}
		// Written only now: the wait for a slot can be long enough for the time to
		// pass, or for the rider to remove or change it.
		msg, ok := s.compose(r)
		if !ok {
			<-slots
			continue
		}
		o := &outcome{r: r}
		outcomes = append(outcomes, o)
		wg.Go(func() {
			defer func() { <-slots }()
			o.status, o.err = s.o.Push.Send(ctx, r.sub(), msg)
		})
	}
	wg.Wait()
	s.settle(ctx, outcomes)
}

// settle removes what was sent, every reminder of an endpoint that is gone,
// and one refused three times; anything else is kept for the next tick, and so
// is a reminder set again while the old one was being sent.
func (s *Service) settle(ctx context.Context, outcomes []*outcome) {
	s.mu.Lock()
	defer s.mu.Unlock()
	sent, badKey, gaveUp, retrying := 0, 0, 0, 0
	lastErr := ""
	for _, o := range outcomes {
		switch {
		case o.err != nil:
			if ctx.Err() != nil {
				continue // shutting down: kept, and sent after the restart
			}
			retrying++
			lastErr = o.err.Error()
		case o.status >= 200 && o.status < 300:
			sent++
			if s.pending[o.r.ID] == o.r {
				s.remove(o.r.ID)
			}
		case o.status == http.StatusNotFound || o.status == http.StatusGone:
			n := 0
			for id, r := range s.pending {
				if r.Endpoint == o.r.Endpoint {
					n++
					s.remove(id)
				}
			}
			if !s.loaded {
				s.goneEndpoints[o.r.Endpoint] = true
			}
			s.o.Log.Info("reminders: a subscription has ended; its reminders are deleted", "endpoint", endpointHash(o.r.Endpoint), "count", n)
		case o.status == http.StatusUnauthorized || o.status == http.StatusForbidden:
			// About our key, not the rider's subscription: a bad key must not
			// empty the store.
			badKey++
			lastErr = fmt.Sprintf("the push service refused our key: HTTP %d", o.status)
		case o.status >= 400 && o.status < 500 && o.status != http.StatusTooManyRequests:
			s.sendFailures++
			lastErr = fmt.Sprintf("the push service refused the message: HTTP %d", o.status)
			if s.pending[o.r.ID] == o.r {
				if o.r.refused++; o.r.refused >= refusals {
					gaveUp++
					s.remove(o.r.ID)
				}
			}
		default:
			retrying++
			lastErr = fmt.Sprintf("the push service answered HTTP %d", o.status)
		}
	}
	s.sent += sent
	s.dropped += gaveUp
	s.sendFailures += retrying + badKey
	if badKey > 0 {
		s.o.Log.Error("reminders: the push service refused our key (401 or 403); reminders are kept: check the VAPID pair", "count", badKey)
	}
	if gaveUp > 0 {
		s.o.Log.Warn("reminders: messages refused three times; dropped", "count", gaveUp, "err", lastErr)
	}
	if retrying > 0 {
		s.o.Log.Warn("reminders: some messages weren't taken; trying again", "count", retrying, "err", lastErr)
	}
	if sent > 0 {
		s.o.Log.Info("reminders: sent", "count", sent)
	}
	if sent > 0 || lastErr != "" {
		s.sendErr = lastErr
	}
}

// Health is the push line of /healthz: counts and reasons, never an endpoint
// or a key.
type Health struct {
	On  bool   `json:"on"`
	Why string `json:"why,omitempty"` // why push is off
	// Kept is whether reminders survive a restart; Note says why not.
	Kept      bool   `json:"kept"`
	Note      string `json:"note,omitempty"`
	Unread    bool   `json:"unread,omitempty"` // the store hasn't been read yet
	Pending   int    `json:"pending"`
	Endpoints int    `json:"endpoints"`
	Sent      int    `json:"sent"`              // since the process started
	Dropped   int    `json:"dropped,omitempty"` // refused three times, or no longer in the timetable
	Failures  int    `json:"failures,omitempty"`
	LastError string `json:"lastError,omitempty"`
	// The store's own.
	StoreFailures  int    `json:"storeFailures,omitempty"`
	StoreLastError string `json:"storeLastError,omitempty"`
}

func (s *Service) Health() Health {
	s.mu.Lock()
	defer s.mu.Unlock()
	h := Health{On: s.o.Push != nil, Kept: s.o.Store != nil, Unread: !s.loaded, Pending: len(s.pending), Sent: s.sent, Dropped: s.dropped,
		Failures: s.sendFailures, LastError: s.sendErr, StoreFailures: s.storeFailures, StoreLastError: s.storeErr}
	if !h.On {
		h.Why = s.o.Why
	}
	if !h.Kept {
		h.Note = s.o.StoreWhy
	}
	seen := map[string]bool{}
	for _, r := range s.pending {
		seen[r.Endpoint] = true
	}
	h.Endpoints = len(seen)
	return h
}
