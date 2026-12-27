package history

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sort"
	"sync"
	"time"

	"github.com/pronei/caltrip/services/live/internal/merge"
)

const (
	// DefaultEvery is how often the days that changed are written.
	DefaultEvery = 5 * time.Minute
	// Keep is how many service days are read on start and kept in memory.
	Keep = 30
	// writeTimeout bounds one object's write or read; a store that ignores it
	// holds only the writer, never a poll or a request.
	writeTimeout = 20 * time.Second
	// flushTimeout bounds the last write on shutdown. It is under the time
	// cmd/live waits for Run to return (shutdownTimeout), which is under Fly's
	// 5 s, so a store that is down is logged before the process is killed.
	flushTimeout = 3 * time.Second
)

// Options configures a Keeper.
type Options struct {
	// Store keeps the days. Nil: history is kept in memory only (and says so
	// in /healthz); nothing survives a restart.
	Store Store
	// Why is said in /healthz when Store is nil.
	Why      string
	Location *time.Location // service days are counted here (Pacific)
	Now      func() time.Time
	Every    time.Duration // default DefaultEvery
	Replay   bool          // the file says source "replay"
	Log      *slog.Logger
}

// Keeper records runs as the poller hands them over, writes the days to the
// store off the poll path, and serves the aggregate file. Every method is
// safe to call from any goroutine; none waits on the store.
type Keeper struct {
	o Options

	mu       sync.Mutex
	days     map[string]*day
	lastAsOf time.Time
	// The served file, rebuilt when the record has changed.
	file      []byte
	etag      string
	content   []byte // the file's figures, to tell a change from a new asOf
	built     time.Time
	fileVer   int
	ver       int // bumped on every change to any day
	lastWrite *time.Time
	lastErr   string
	writes    int
	failures  int
}

// New makes a Keeper. Run must be called for the store to be read and
// written; without it the record is kept in memory.
func New(o Options) *Keeper {
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Every <= 0 {
		o.Every = DefaultEvery
	}
	if o.Log == nil {
		o.Log = slog.Default()
	}
	if o.Location == nil {
		o.Location = time.UTC
	}
	return &Keeper{o: o, days: map[string]*day{}, fileVer: -1}
}

func (k *Keeper) source() string {
	if k.o.Replay {
		return "replay"
	}
	return "511"
}

// day returns the service day's record, making it. Called with mu held.
func (k *Keeper) day(date string) *day {
	d := k.days[date]
	if d == nil {
		d = &day{date: date, runs: map[string]*runState{}, loaded: k.o.Store == nil}
		k.days[date] = d
	}
	return d
}

// Observe hands the keeper the trip views of one merge. asOf is when 511
// published the trip-updates copy they were made from; a copy already seen
// is skipped, so the poller can call this on every merge. It touches memory
// only.
func (k *Keeper) Observe(asOf *time.Time, trips map[string]*merge.TripView) {
	if k == nil || asOf == nil {
		return
	}
	k.mu.Lock()
	defer k.mu.Unlock()
	if asOf.Equal(k.lastAsOf) {
		return
	}
	k.lastAsOf = *asOf
	if k.observe(*asOf, k.o.Now(), trips) {
		k.ver++
	}
}

// serviceDate is the service day containing t, as YYYY-MM-DD.
func (k *Keeper) serviceDate(t time.Time) time.Time {
	l := t.In(k.o.Location)
	return time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, k.o.Location)
}

// window is the last Keep service days up to today's, newest first.
func (k *Keeper) window(now time.Time) []string {
	today := k.serviceDate(now)
	out := make([]string, Keep)
	for i := range out {
		out[i] = today.AddDate(0, 0, -i).Format(time.DateOnly)
	}
	return out
}

// Run reads the last 30 days from the store, then writes the days that
// changed every Every, until ctx ends, when it writes them once more and
// returns: wait for that before exiting, or the last write is lost. A day
// isn't written until it has been read (or found missing), so a restart never
// overwrites what it hasn't seen; a failed read or write is logged and tried
// again at the next tick. Without a store it only drops old days.
func (k *Keeper) Run(ctx context.Context) {
	tick := time.NewTicker(k.o.Every)
	defer tick.Stop()
	k.load(ctx)
	for {
		select {
		case <-ctx.Done():
			c, cancel := context.WithTimeout(context.Background(), flushTimeout)
			k.write(c)
			cancel()
			return
		case <-tick.C:
			k.load(ctx)
			k.write(ctx)
		}
	}
}

// Tick is one of Run's ticks, for tests: read what isn't read yet, write what
// changed.
func (k *Keeper) Tick(ctx context.Context) {
	k.load(ctx)
	k.write(ctx)
}

// load reads the window's days that haven't been read, and drops days that
// have left it.
func (k *Keeper) load(ctx context.Context) {
	now := k.o.Now()
	win := k.window(now)
	k.mu.Lock()
	keep := map[string]bool{}
	for _, d := range win {
		keep[d] = true
	}
	for date := range k.days {
		if !keep[date] && date < win[len(win)-1] {
			delete(k.days, date)
			k.ver++
		}
	}
	var todo []string
	for _, date := range win {
		if d := k.days[date]; d == nil || !d.loaded {
			todo = append(todo, date)
		}
	}
	k.mu.Unlock()
	if k.o.Store == nil {
		return
	}
	failed := 0
	var lastErr error
	for _, date := range todo {
		if ctx.Err() != nil {
			return
		}
		c, cancel := context.WithTimeout(ctx, writeTimeout)
		b, err := k.o.Store.Get(c, key(date))
		cancel()
		var stored Day
		switch {
		case errors.Is(err, ErrNotFound):
		case err != nil:
			failed++
			lastErr = err
			continue
		default:
			if err := json.Unmarshal(b, &stored); err != nil {
				// A day that can't be read is left alone, not overwritten.
				failed++
				lastErr = errors.New("history: " + key(date) + " isn't a day's record")
				continue
			}
		}
		k.mu.Lock()
		d := k.day(date)
		observed := len(d.runs) > 0
		for n, r := range stored.Trains {
			if r != nil {
				restore(d, n, r)
			}
		}
		d.loaded = true
		if len(stored.Trains) > 0 {
			d.version++
			k.ver++
			if !observed {
				d.written = d.version // memory is what the store holds
			}
		}
		k.mu.Unlock()
	}
	if failed > 0 {
		k.mu.Lock()
		k.lastErr = lastErr.Error()
		k.mu.Unlock()
		k.o.Log.Warn("history: couldn't read days from the store; trying again at the next write", "days", failed, "err", lastErr)
	}
}

// write puts each loaded day that changed since its last write.
func (k *Keeper) write(ctx context.Context) {
	if k.o.Store == nil {
		return
	}
	type job struct {
		date    string
		version int
		body    []byte
	}
	now := k.o.Now()
	k.mu.Lock()
	var jobs []job
	for date, d := range k.days {
		if !d.loaded || d.version == d.written {
			continue
		}
		b, _ := json.Marshal(d.objectAt(k.source(), now))
		jobs = append(jobs, job{date, d.version, b})
	}
	k.mu.Unlock()
	sort.Slice(jobs, func(i, j int) bool { return jobs[i].date > jobs[j].date })
	for _, j := range jobs {
		c, cancel := context.WithTimeout(ctx, writeTimeout)
		err := k.o.Store.Put(c, key(j.date), j.body)
		cancel()
		k.mu.Lock()
		if err != nil {
			k.lastErr = err.Error()
			k.failures++
			k.mu.Unlock()
			k.o.Log.Warn("history: write failed; trying again at the next write", "day", j.date, "err", err)
			continue
		}
		if d := k.days[j.date]; d != nil && d.written < j.version {
			d.written = j.version
		}
		t := now.UTC()
		k.lastWrite, k.lastErr = &t, ""
		k.writes++
		k.mu.Unlock()
	}
}

// objectAt is the day's object as of now: each run's worst lateness counts
// the stops reached by then.
func (d *day) objectAt(source string, now time.Time) *Day {
	o := d.object(source, now)
	for n, r := range d.runs {
		o.Trains[n].WorstSec = r.worst(now)
	}
	return o
}

func key(date string) string { return "days/" + date + ".json" }

// Days returns the record as objects, newest first, for tests and tools.
func (k *Keeper) Days() []*Day {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.o.Now()
	var out []*Day
	for _, d := range k.days {
		if len(d.runs) > 0 {
			out = append(out, d.objectAt(k.source(), now))
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date > out[j].Date })
	return out
}

// Health is the history line of /healthz. It never holds a key, a URL, a
// bucket's address or a signature.
type Health struct {
	// Kept is whether days are written to the store and survive a restart.
	Kept bool   `json:"kept"`
	Note string `json:"note,omitempty"`
	// Days is how many service days have runs in memory; Since the first.
	Days      int        `json:"days"`
	Since     string     `json:"since,omitempty"`
	Unread    int        `json:"unread,omitempty"` // days of the last 30 not read from the store yet
	Pending   int        `json:"pending,omitempty"`
	LastWrite *time.Time `json:"lastWrite,omitempty"`
	Writes    int        `json:"writes"`
	Failures  int        `json:"failures,omitempty"`
	LastError string     `json:"lastError,omitempty"`
}

func (k *Keeper) Health() Health {
	k.mu.Lock()
	defer k.mu.Unlock()
	h := Health{Kept: k.o.Store != nil, LastWrite: k.lastWrite, Writes: k.writes, Failures: k.failures, LastError: k.lastErr}
	if !h.Kept {
		h.Note = k.o.Why
		if h.Note == "" {
			h.Note = "history is kept in memory only and is lost on restart"
		}
	}
	for _, d := range k.days {
		if len(d.runs) > 0 {
			h.Days++
			if h.Since == "" || d.date < h.Since {
				h.Since = d.date
			}
		}
		if d.loaded && d.version != d.written && k.o.Store != nil {
			h.Pending++
		}
	}
	if k.o.Store != nil {
		for _, date := range k.window(k.o.Now()) {
			if d := k.days[date]; d == nil || !d.loaded {
				h.Unread++
			}
		}
	}
	return h
}
