// Package history keeps a record of how each Caltrain train has run: for
// each train on each service day, how late it reached its last stop and its
// worst lateness on the way, taken from 511's predictions as the service saw
// them. It serves the last 7 and 30 days of that as one small file
// (GET /history/trains) and keeps the days in an object store (R2) so they
// survive the machine being replaced.
//
// Only what was seen live is recorded. A train the service never saw in
// 511's trip updates that day has no record: the timetable alone is not an
// observation.
package history

import (
	"math"
	"time"

	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
)

// OnTimeUnder is Caltrain's own line: "Trains are considered on-time if they
// arrive within less than six minutes of the scheduled arrival time at
// end-line locations" (Caltrain, Executive Director's Monthly Report, March
// 2026, p. 8; docs/facts.md). A run at its last stop less than this late is on
// time; this late or more is late.
const OnTimeUnder = 6 * time.Minute

// Run is one train on one service day, as recorded. It is what a day's object
// holds, per train number.
type Run struct {
	// Cancelled: 511 marked the trip cancelled, or skipped its last stop (a
	// train terminated mid-run, which Caltrain also counts as cancelled). The
	// last copy that said anything about the run decides.
	Cancelled bool `json:"cancelled,omitempty"`
	// LateSec is how late the train reached its last stop, in seconds (negative
	// when early), from 511's last prediction for that stop made before the
	// time it predicted. Absent until 511 has predicted the last stop.
	LateSec *int `json:"lateSec,omitempty"`
	// PredictedAt is when the copy behind LateSec was published, and ArrivesAt
	// the arrival it predicted: the run is finished once ArrivesAt has passed.
	PredictedAt *time.Time `json:"predictedAt,omitempty"`
	ArrivesAt   *time.Time `json:"arrivesAt,omitempty"`
	// WorstSec is the worst lateness at any stop reached so far, each stop's
	// taken as LateSec is (its last prediction before the train got there).
	WorstSec *int `json:"worstSec,omitempty"`
	// SeenAt is when the last copy that said anything about the run was
	// published.
	SeenAt time.Time `json:"seenAt"`
}

// Done is whether the run counts: cancelled, or its last stop reached.
func (r *Run) Done(now time.Time) bool {
	return r.Cancelled || (r.LateSec != nil && r.ArrivesAt != nil && !now.Before(*r.ArrivesAt))
}

// OnTime is whether a done run counts as on time.
func (r *Run) OnTime() bool {
	return !r.Cancelled && r.LateSec != nil && time.Duration(*r.LateSec)*time.Second < OnTimeUnder
}

// Day is one service day's object, days/YYYY-MM-DD.json.
type Day struct {
	Date      string          `json:"date"`
	Source    string          `json:"source"` // "511" | "replay"
	UpdatedAt time.Time       `json:"updatedAt"`
	Trains    map[string]*Run `json:"trains"`
}

// pred is one stop's prediction as kept: its lateness, when the copy was
// published, and the time it predicted.
type pred struct {
	sec      int
	asOf, at time.Time
}

// runState is a run being recorded: the Run and, in memory only, each stop's
// last prediction.
type runState struct {
	Run
	stops map[int]pred
	// floor is a worst lateness from before a restart, at stops whose own
	// predictions weren't kept.
	floor *int
}

// day is one service day in memory.
type day struct {
	date    string
	runs    map[string]*runState
	version int // bumped on every change; the writer compares it
	written int // the version last written to the store
	loaded  bool
}

func (d *day) object(source string, now time.Time) *Day {
	o := &Day{Date: d.date, Source: source, UpdatedAt: now.UTC(), Trains: map[string]*Run{}}
	for n, r := range d.runs {
		run := r.Run
		o.Trains[n] = &run
	}
	return o
}

// observe folds one copy of 511's trip updates, as the merge read it, into
// the record. asOf is when 511 published the copy. Only trip views that carry
// something from 511 are recorded; changed reports whether anything did.
func (k *Keeper) observe(asOf, now time.Time, trips map[string]*merge.TripView) (changed bool) {
	for number, v := range trips {
		if v == nil || v.ServiceDate == "" || !live(v) {
			continue
		}
		d := k.day(v.ServiceDate)
		r := d.runs[number]
		if r == nil {
			r = &runState{stops: map[int]pred{}}
			d.runs[number] = r
		}
		if asOf.Before(r.SeenAt) {
			continue // an older copy than one already folded in (a replay looping, or a restart)
		}
		if foldRun(r, asOf, now, v) {
			d.version++
			changed = true
		}
	}
	return changed
}

// live: 511 said something about this run in this copy.
func live(v *merge.TripView) bool {
	if v.Status == "cancelled" {
		return true
	}
	for _, s := range v.Stops {
		if s.Provenance != merge.FromSchedule && (s.ExpectedAt != nil || s.Status == "skipped") {
			return true
		}
	}
	return false
}

// foldRun applies one copy to one run.
func foldRun(r *runState, asOf, now time.Time, v *merge.TripView) bool {
	before := r.Run
	r.SeenAt = asOf
	last := len(v.Stops) - 1
	if v.Status == "cancelled" || (last >= 0 && v.Stops[last].Status == "skipped") {
		r.Cancelled = true
		return !sameRun(before, r.Run)
	}
	r.Cancelled = false
	for i, s := range v.Stops {
		if s.ExpectedAt == nil || s.Provenance == merge.FromSchedule || s.Status == "skipped" {
			continue
		}
		// A prediction counts only when made before the time it predicts: one
		// published after the train got there isn't a prediction of it.
		if !asOf.Before(*s.ExpectedAt) {
			continue
		}
		if p, ok := r.stops[i]; ok && asOf.Before(p.asOf) {
			continue
		}
		r.stops[i] = pred{sec: lateness(s), asOf: asOf, at: *s.ExpectedAt}
	}
	if p, ok := r.stops[last]; ok {
		sec, predicted, arrives := p.sec, p.asOf, p.at
		r.LateSec, r.PredictedAt, r.ArrivesAt = &sec, &predicted, &arrives
	}
	r.WorstSec = r.worst(now)
	return !sameRun(before, r.Run)
}

// worst is the worst lateness at the stops reached by now (each stop's
// prediction is final once its time has passed), and the floor kept from
// before a restart.
func (r *runState) worst(now time.Time) *int {
	w := r.floor
	for _, p := range r.stops {
		if now.Before(p.at) {
			continue
		}
		if w == nil || p.sec > *w {
			sec := p.sec
			w = &sec
		}
	}
	return w
}

// lateness is how late a stop's prediction has the train, in seconds,
// measured as the merge measures DelayMinutes: the predicted arrival against
// the timetable's, or the predicted departure where a dwell is published and
// 511 predicted one. ScheduledAt is the timetabled departure; where it and
// the merge's minutes disagree the prediction was an arrival, measured
// against the timetabled arrival.
func lateness(s merge.TripStop) int {
	sec := int(s.ExpectedAt.Sub(s.ScheduledAt) / time.Second)
	if s.Arrives == "" || s.DelayMinutes == nil || roundMinutes(sec) == *s.DelayMinutes {
		return sec
	}
	dep, err1 := schedule.ParseHHMM(s.Departs)
	arr, err2 := schedule.ParseHHMM(s.Arrives)
	if err1 != nil || err2 != nil {
		return sec
	}
	dwell := (dep - arr + 24*60) % (24 * 60)
	return sec + dwell*60
}

func roundMinutes(sec int) int { return int(math.Round(float64(sec) / 60)) }

func sameRun(a, b Run) bool {
	return a.Cancelled == b.Cancelled && eqInt(a.LateSec, b.LateSec) && eqInt(a.WorstSec, b.WorstSec) &&
		eqTime(a.PredictedAt, b.PredictedAt) && eqTime(a.ArrivesAt, b.ArrivesAt)
}

func eqInt(a, b *int) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

func eqTime(a, b *time.Time) bool { return (a == nil) == (b == nil) && (a == nil || a.Equal(*b)) }

// restore folds a run read from the store into memory. The store's copy is
// from before a restart; what is in memory came after it, so a stop the
// memory has a prediction for keeps it, and the stored run fills the rest.
func restore(d *day, number string, stored *Run) {
	r := d.runs[number]
	if r == nil {
		d.runs[number] = &runState{Run: *stored, stops: map[int]pred{}, floor: stored.WorstSec}
		return
	}
	if r.PredictedAt == nil || (stored.PredictedAt != nil && stored.PredictedAt.After(*r.PredictedAt)) {
		r.LateSec, r.PredictedAt, r.ArrivesAt = stored.LateSec, stored.PredictedAt, stored.ArrivesAt
	}
	if stored.SeenAt.After(r.SeenAt) {
		r.Cancelled, r.SeenAt = stored.Cancelled, stored.SeenAt
	}
	if stored.WorstSec != nil && (r.floor == nil || *stored.WorstSec > *r.floor) {
		w := *stored.WorstSec
		r.floor = &w
	}
	if r.floor != nil && (r.WorstSec == nil || *r.floor > *r.WorstSec) {
		w := *r.floor
		r.WorstSec = &w
	}
}
