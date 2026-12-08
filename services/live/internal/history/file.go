package history

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
	"sort"
	"time"
)

// Span is one train's record over the last N service days.
type Span struct {
	// Days is the days the train was observed and finished (or was
	// cancelled), not the days in the span.
	Days      int `json:"days"`
	OnTime    int `json:"onTime"`
	Cancelled int `json:"cancelled"`
	// MedianLate is the median lateness at the last stop of the days it ran,
	// in whole minutes (negative: early); null when it ran on none.
	MedianLate *int `json:"medianLate"`
}

// TrainHistory is one train's line in the file.
type TrainHistory struct {
	D7  Span `json:"d7"`
	D30 Span `json:"d30"`
}

// File is GET /history/trains.
type File struct {
	AsOf   time.Time `json:"asOf"`
	Source string    `json:"source"` // "511" | "replay"
	// Since is the first service day in the record; until 30 days have passed
	// since it, the 30-day figures cover fewer days than they say.
	Since *string `json:"since"`
	// OnTimeUnderMinutes: a run is on time when it reached its last stop less
	// than this many minutes late (Caltrain's definition, docs/facts.md).
	OnTimeUnderMinutes int                     `json:"onTimeUnderMinutes"`
	Trains             map[string]TrainHistory `json:"trains"`
}

// spans returns each train's 7- and 30-day figures as of now, and the
// first day recorded. Called with mu held.
func (k *Keeper) spans(now time.Time) (map[string]TrainHistory, *string) {
	win := k.window(now) // newest first: win[0] is today
	in7 := map[string]bool{}
	for _, d := range win[:7] {
		in7[d] = true
	}
	type acc struct{ d7, d30 []*Run }
	by := map[string]*acc{}
	var since *string
	for _, date := range win {
		d := k.days[date]
		if d == nil || len(d.runs) == 0 {
			continue
		}
		dd := date
		since = &dd // win runs newest to oldest
		for n, r := range d.runs {
			run := r.Run
			if !run.Done(now) {
				continue
			}
			a := by[n]
			if a == nil {
				a = &acc{}
				by[n] = a
			}
			a.d30 = append(a.d30, &run)
			if in7[date] {
				a.d7 = append(a.d7, &run)
			}
		}
	}
	out := map[string]TrainHistory{}
	for n, a := range by {
		out[n] = TrainHistory{D7: span(a.d7), D30: span(a.d30)}
	}
	return out, since
}

func span(runs []*Run) Span {
	s := Span{Days: len(runs)}
	var late []int
	for _, r := range runs {
		switch {
		case r.Cancelled:
			s.Cancelled++
		case r.LateSec != nil:
			late = append(late, *r.LateSec)
			if r.OnTime() {
				s.OnTime++
			}
		}
	}
	s.MedianLate = medianMinutes(late)
	return s
}

// medianMinutes is the median of secs in whole minutes: the middle value, or
// the mean of the two middle values of an even number, rounded half away
// from zero.
func medianMinutes(secs []int) *int {
	if len(secs) == 0 {
		return nil
	}
	s := append([]int(nil), secs...)
	sort.Ints(s)
	n := len(s)
	m := float64(s[n/2])
	if n%2 == 0 {
		m = float64(s[n/2-1]+s[n/2]) / 2
	}
	v := int(math.Round(m / 60))
	return &v
}

// rebuildAfter: the file is rebuilt at most this often when nothing was
// observed, since runs finish as the clock moves.
const rebuildAfter = time.Minute

// File returns GET /history/trains and its ETag. The body changes only when a
// figure does; the ETag is its hash. It reads memory only.
func (k *Keeper) File() ([]byte, string) {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.o.Now()
	if k.file != nil && k.fileVer == k.ver && now.Sub(k.built) < rebuildAfter && !now.Before(k.built) {
		return k.file, k.etag
	}
	trains, since := k.spans(now)
	content, _ := json.Marshal(struct {
		S *string
		T map[string]TrainHistory
	}{since, trains})
	k.fileVer, k.built = k.ver, now
	if k.file != nil && bytes.Equal(content, k.content) {
		return k.file, k.etag
	}
	f := File{AsOf: now.UTC(), Source: k.source(), Since: since, OnTimeUnderMinutes: int(OnTimeUnder / time.Minute), Trains: trains}
	b, _ := json.Marshal(f)
	sum := sha256.Sum256(b)
	k.file, k.content, k.etag = b, content, `"`+hex.EncodeToString(sum[:8])+`"`
	return k.file, k.etag
}
