package traffic

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/paulmach/orb"
	"github.com/paulmach/orb/simplify"
)

// MaxAge: File reports !ok once the last complete copy is older than this.
const MaxAge = 15 * time.Minute

// Budget is the most the file may be, gzipped. Over it, the simplification
// tolerance doubles until it fits.
const Budget = 150 << 10

const (
	defaultEvery     = 3 * time.Minute
	defaultPerDay    = 13000
	defaultIdleAfter = 15 * time.Minute
	// refusalBackoff is how long nothing is fetched after a 403 or 429.
	refusalBackoff = 15 * time.Minute
	// refreshDeadline bounds one refresh, every tile included.
	refreshDeadline = 20 * time.Second
	// fetchConcurrency tiles are fetched at a time.
	fetchConcurrency = 4
	// toleranceM is the first simplification tolerance, in metres.
	toleranceM = 15.0
)

type Options struct {
	Fetch     func(ctx context.Context, t Tile) ([]byte, error) // nil: traffic is off
	Every     time.Duration                                     // default 3 * time.Minute
	PerDay    int                                               // default 13000 tiles
	IdleAfter time.Duration                                     // default 15 * time.Minute
	Now       func() time.Time
	Log       *slog.Logger
	Sample    []byte // replay: served as it is, with source "replay"
	// Caption is TomTom's copyright caption, asked for at most once a day; nil or failing: "© TomTom".
	Caption func(ctx context.Context) (string, error)
}

type Health struct {
	Enabled    bool       `json:"enabled"`
	AsOf       *time.Time `json:"asOf"`
	TilesToday int        `json:"tilesToday"`
	Cap        int        `json:"cap"`
	Capped     bool       `json:"capped"`
	LastError  string     `json:"lastError,omitempty"`
}

type Service struct {
	o     Options
	tiles []Tile
	kick  chan struct{}

	mu           sync.Mutex
	body         []byte
	etag         string
	asOf         time.Time
	asked        time.Time // the last File() call
	lastAttempt  time.Time
	day          time.Time // the UTC day tilesToday counts
	tilesToday   int
	backoffUntil time.Time
	lastErr      string
	caption      string        // TomTom's, once asked for
	captionAt    time.Time     // when it was last asked for
	pending      bool          // a request kicked a refresh that hasn't settled yet
	settled      chan struct{} // closed, and replaced, each time a kick or tick settles
}

func New(o Options) *Service {
	if o.Every <= 0 {
		o.Every = defaultEvery
	}
	if o.PerDay <= 0 {
		o.PerDay = defaultPerDay
	}
	if o.IdleAfter <= 0 {
		o.IdleAfter = defaultIdleAfter
	}
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Log == nil {
		o.Log = slog.Default()
	}
	s := &Service{o: o, tiles: Tiles(BBox, Zoom), kick: make(chan struct{}, 1), settled: make(chan struct{})}
	if o.Sample != nil {
		s.body, s.etag = o.Sample, etagOf(o.Sample)
	}
	// The day's spend so far is unknown after a restart: assume the service
	// has been fetching all day at the full rate, so restarts can't add up to
	// more than the cap.
	now := o.Now().UTC()
	s.day = dayOf(now)
	if s.enabled() {
		perDay := float64(len(s.tiles)) * float64(24*time.Hour) / float64(o.Every)
		s.tilesToday = int(math.Round(now.Sub(s.day).Hours() / 24 * perDay))
	}
	return s
}

func dayOf(t time.Time) time.Time { return t.UTC().Truncate(24 * time.Hour) }

func etagOf(b []byte) string {
	h := sha256.Sum256(b)
	return `"` + hex.EncodeToString(h[:8]) + `"`
}

func (s *Service) enabled() bool { return s.o.Fetch != nil && s.o.Sample == nil }

// File returns the last complete file. It marks the file as asked for now
// and, after a quiet spell, starts a refresh at once.
func (s *Service) File() (body []byte, etag string, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.o.Sample != nil {
		return s.body, s.etag, true
	}
	if !s.enabled() {
		return nil, "", false
	}
	now := s.o.Now()
	quiet := s.asked.IsZero() || now.Sub(s.asked) >= s.o.IdleAfter
	s.asked = now
	if quiet {
		s.pending = true
		select {
		case s.kick <- struct{}{}:
		default:
		}
	}
	if s.body == nil || now.Sub(s.asOf) > MaxAge {
		return nil, "", false
	}
	return s.body, s.etag, true
}

// WaitRefresh waits, up to max, for a refresh a request has just started (after a quiet spell) to settle, so
// the first rider after a quiet spell gets the file rather than a 503. It returns at once when none is pending.
func (s *Service) WaitRefresh(ctx context.Context, max time.Duration) {
	s.mu.Lock()
	pending, ch := s.pending, s.settled
	s.mu.Unlock()
	if !pending {
		return
	}
	t := time.NewTimer(max)
	defer t.Stop()
	select {
	case <-ch:
	case <-t.C:
	case <-ctx.Done():
	}
}

// settle wakes whoever waits in WaitRefresh.
func (s *Service) settle() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pending = false
	close(s.settled)
	s.settled = make(chan struct{})
}

// Health is the traffic line of /healthz. It never carries the key or a URL.
func (s *Service) Health() Health {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.rollDay(s.o.Now())
	h := Health{Enabled: s.enabled(), TilesToday: s.tilesToday, Cap: s.o.PerDay, LastError: s.lastErr}
	h.Capped = h.Enabled && s.tilesToday+len(s.tiles) > s.o.PerDay
	if !s.asOf.IsZero() {
		t := s.asOf.UTC()
		h.AsOf = &t
	}
	return h
}

func (s *Service) rollDay(now time.Time) {
	if d := dayOf(now); !d.Equal(s.day) {
		s.day, s.tilesToday = d, 0
	}
}

// Run refreshes every Every while someone has asked for the file within
// IdleAfter, and at once when someone asks after a quiet spell. It returns at
// once when traffic is off.
func (s *Service) Run(ctx context.Context) {
	if !s.enabled() {
		return
	}
	t := time.NewTicker(s.o.Every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.tick(ctx)
		case <-s.kick:
			s.maybeRefresh(ctx, true)
		}
	}
}

func (s *Service) tick(ctx context.Context) { s.maybeRefresh(ctx, false) }

// maybeRefresh refreshes when someone asked within IdleAfter, the cap allows
// a whole refresh, no refusal is being waited out, and (on a tick) the last
// attempt is at least half an interval old, so a kick and the next tick don't
// both fetch.
func (s *Service) maybeRefresh(ctx context.Context, kicked bool) {
	defer s.settle()
	s.mu.Lock()
	now := s.o.Now()
	s.rollDay(now)
	asked := !s.asked.IsZero() && now.Sub(s.asked) < s.o.IdleAfter
	go_ := asked && !now.Before(s.backoffUntil)
	if !kicked && !s.lastAttempt.IsZero() && now.Sub(s.lastAttempt) < s.o.Every/2 {
		go_ = false
	}
	if go_ && s.tilesToday+len(s.tiles) > s.o.PerDay {
		go_ = false
		s.lastErr = "daily cap reached"
	}
	s.mu.Unlock()
	if go_ {
		s.refresh(ctx)
	}
}

// refresh fetches every tile, four at a time inside refreshDeadline. Only a
// refresh in which every tile succeeds replaces the file. A refusal stops it at
// once and holds off fetching for refusalBackoff.
func (s *Service) refresh(parent context.Context) {
	s.mu.Lock()
	start := s.o.Now()
	s.lastAttempt = start
	s.mu.Unlock()

	ctx, cancel := context.WithTimeout(parent, refreshDeadline)
	defer cancel()
	results := make([][]byte, len(s.tiles))
	var (
		wg       sync.WaitGroup
		errMu    sync.Mutex
		firstErr error
	)
	sem := make(chan struct{}, fetchConcurrency)
	for i, t := range s.tiles {
		// Stop starting tiles once one has failed.
		select {
		case sem <- struct{}{}:
		case <-ctx.Done():
		}
		if ctx.Err() != nil {
			break
		}
		s.mu.Lock()
		s.tilesToday++ // every request counts, whatever it answers
		s.mu.Unlock()
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-sem }()
			b, err := s.o.Fetch(ctx, t)
			if err != nil {
				errMu.Lock()
				if firstErr == nil || errors.Is(err, ErrRefused) && !errors.Is(firstErr, ErrRefused) {
					firstErr = err
				}
				errMu.Unlock()
				cancel()
				return
			}
			results[i] = b
		}()
	}
	wg.Wait()

	var segs []Segment
	err := firstErr
	if err == nil {
		if ctx.Err() != nil {
			err = fmt.Errorf("refresh: %w", ctx.Err())
		}
	}
	if err == nil {
		for i, b := range results {
			ss, rerr := Reduce(b, s.tiles[i])
			if rerr != nil {
				err = rerr
				break
			}
			segs = append(segs, ss...)
		}
	}
	var body []byte
	if err == nil {
		body, err = build(segs, start, s.attribution(parent, start))
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil {
		msg := safe(err)
		s.lastErr = msg
		if errors.Is(err, ErrRefused) {
			s.backoffUntil = s.o.Now().Add(refusalBackoff)
			s.o.Log.Error("traffic: TomTom refused; no fetching for 15 minutes", "err", msg, "tilesToday", s.tilesToday)
		} else {
			s.o.Log.Warn("traffic: refresh failed; keeping the last complete file", "err", msg)
		}
		return
	}
	s.body, s.etag, s.asOf, s.lastErr = body, etagOf(body), start, ""
	s.o.Log.Info("traffic: refreshed", "bytes", len(body), "segments", len(segs), "tilesToday", s.tilesToday)
}

// urlish is anything that looks like a URL.
var urlish = regexp.MustCompile(`[a-zA-Z][a-zA-Z0-9+.-]*://[^\s"']*`)

// defaultAttribution is the credit until TomTom's own caption is had.
const defaultAttribution = "© TomTom"

// attribution is TomTom's caption, asked for at most once a day (and not
// again for a day after a failure); "© TomTom" until it is had.
func (s *Service) attribution(ctx context.Context, now time.Time) string {
	s.mu.Lock()
	due := s.o.Caption != nil && (s.captionAt.IsZero() || now.Sub(s.captionAt) >= 24*time.Hour)
	if due {
		s.captionAt = now
	}
	s.mu.Unlock()
	if due {
		c, err := s.o.Caption(ctx)
		if err != nil {
			s.o.Log.Warn("traffic: no TomTom caption; crediting © TomTom", "err", safe(err))
		}
		s.mu.Lock()
		if err == nil {
			s.caption = c
		}
		s.mu.Unlock()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.caption != "" {
		return s.caption
	}
	return defaultAttribution
}

// safe is an error's text with every URL replaced and anything from a "?" on
// cut, so a URL that slipped into it can't take its query (and the key) with it.
func safe(err error) string {
	s := urlish.ReplaceAllString(err.Error(), "[url]")
	if i := strings.IndexByte(s, '?'); i >= 0 {
		s = s[:i] + "[query removed]"
	}
	return s
}

// build writes the file: one MultiLineString per step present, coordinates to
// 5 decimals, each line simplified to toleranceM, doubling the tolerance until
// it fits Budget gzipped.
func build(segs []Segment, asOf time.Time, attribution string) ([]byte, error) {
	tol := toleranceM
	for range 24 {
		body := encode(segs, asOf, attribution, tol)
		// Coordinate JSON gzips about 4 to 1: a body over 8× the budget can't
		// fit, so the costly compression is skipped for it.
		if len(body) <= 8*Budget && gzLen(body) <= Budget {
			return body, nil
		}
		tol *= 2
	}
	return nil, errors.New("traffic file over budget at every tolerance")
}

func gzLen(b []byte) int {
	var buf bytes.Buffer
	w, _ := gzip.NewWriterLevel(&buf, gzip.DefaultCompression)
	w.Write(b)
	w.Close()
	return buf.Len()
}

// metres per degree at the Bay's latitude, for simplifying in metres.
var (
	mPerDegLat = 111320.0
	mPerDegLon = 111320.0 * math.Cos(37.6*math.Pi/180)
)

func encode(segs []Segment, asOf time.Time, attribution string, tolM float64) []byte {
	byStep := map[Step][][][2]float64{}
	for _, sg := range segs {
		if l := simplified(sg.Line, tolM); l != nil {
			byStep[sg.Step] = append(byStep[sg.Step], l)
		}
	}
	steps := make([]Step, 0, len(byStep))
	for k := range byStep {
		steps = append(steps, k)
	}
	slices.Sort(steps)

	var b bytes.Buffer
	b.WriteString(`{"type":"FeatureCollection","asOf":`)
	at, _ := json.Marshal(asOf.UTC())
	b.Write(at)
	b.WriteString(`,"source":"tomtom","attribution":`)
	attr, _ := json.Marshal(attribution)
	b.Write(attr)
	b.WriteString(`,"features":[`)
	for i, st := range steps {
		if i > 0 {
			b.WriteByte(',')
		}
		fmt.Fprintf(&b, `{"type":"Feature","properties":{"step":%d},"geometry":{"type":"MultiLineString","coordinates":[`, st)
		for j, l := range byStep[st] {
			if j > 0 {
				b.WriteByte(',')
			}
			b.WriteByte('[')
			for k, p := range l {
				if k > 0 {
					b.WriteByte(',')
				}
				b.WriteByte('[')
				b.WriteString(strconv.FormatFloat(p[0], 'f', -1, 64))
				b.WriteByte(',')
				b.WriteString(strconv.FormatFloat(p[1], 'f', -1, 64))
				b.WriteByte(']')
			}
			b.WriteByte(']')
		}
		b.WriteString(`]}}`)
	}
	b.WriteString(`]}`)
	return b.Bytes()
}

// simplified is the line simplified to tolM metres and rounded to 5
// decimals, or nil when what is left is shorter than tolM (a sliver too small
// to draw at that tolerance).
func simplified(line [][2]float64, tolM float64) [][2]float64 {
	ls := make(orb.LineString, len(line))
	for i, p := range line {
		ls[i] = orb.Point{p[0] * mPerDegLon, p[1] * mPerDegLat}
	}
	ls = simplify.DouglasPeucker(tolM).LineString(ls)
	length := 0.0
	for i := 1; i < len(ls); i++ {
		length += math.Hypot(ls[i][0]-ls[i-1][0], ls[i][1]-ls[i-1][1])
	}
	if length < tolM {
		return nil
	}
	out := make([][2]float64, 0, len(ls))
	for _, p := range ls {
		q := [2]float64{round5(p[0] / mPerDegLon), round5(p[1] / mPerDegLat)}
		if n := len(out); n > 0 && out[n-1] == q {
			continue
		}
		out = append(out, q)
	}
	if len(out) < 2 {
		return nil
	}
	return out
}

func round5(v float64) float64 { return math.Round(v*1e5) / 1e5 }
