package reminders

import (
	"sync/atomic"
	"time"

	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
)

// Names are the words a notification uses for a trip and a stop.
type Names struct {
	Trip string // "Train 526"
	Stop string // "San Francisco"
	Path string // the page the notification opens
	// Location is where the operator's times are told.
	Location *time.Location
}

// Live is what an operator's real-time feed says about one departure now.
type Live struct {
	// ExpectedAt is when it is expected to leave; nil with neither Cancelled
	// nor Skipped when the feed says the trip has already been there.
	ExpectedAt *time.Time
	Cancelled  bool
	Skipped    bool // the trip runs, but not to this stop
	AsOf       time.Time
	Source     string // "511" | "replay"
}

// Operator is one transit operator reminders can be set for.
type Operator interface {
	// Resolve checks the trip leaves the stop at scheduledAt in the published
	// timetable, and names both. Its error is UnknownTrip or Mismatch.
	Resolve(trip, stop string, scheduledAt time.Time) (Names, error)
	// Live is what a fresh copy of the feed says about the departure; false
	// when there is no fresh copy or it doesn't mention it.
	Live(trip, stop string, scheduledAt time.Time) (Live, bool)
}

// Caltrain is the Operator backed by the schedule the service loaded and the
// states its poller merges. It makes no request of its own.
type Caltrain struct {
	sched *schedule.Schedule
	state atomic.Pointer[merge.State]
}

func NewCaltrain(s *schedule.Schedule) *Caltrain { return &Caltrain{sched: s} }

// Observe takes the poller's latest state, which nobody changes afterwards.
func (c *Caltrain) Observe(s *merge.State) { c.state.Store(s) }

func (c *Caltrain) Resolve(trip, stop string, scheduledAt time.Time) (Names, error) {
	// A number can have several trains (a holiday trip has its regular train's).
	trains := c.sched.TrainsByNumber(trip)
	if len(trains) == 0 {
		return Names{}, UnknownTrip
	}
	st, ok := c.sched.Station(stop)
	if !ok {
		return Names{}, Mismatch
	}
	today := c.sched.ServiceDay(scheduledAt)
	for _, t := range trains {
		i := t.StopIndex(stop)
		if i < 0 || i == len(t.Stops)-1 { // nothing departs a terminus
			continue
		}
		// After midnight a run can be the day before's.
		for _, day := range []time.Time{today, today.AddDate(0, 0, -1)} {
			if !c.sched.RunsOn(t, day) {
				continue
			}
			if _, departs := c.sched.StopTimes(t, i, day); departs.Equal(scheduledAt) {
				return Names{Trip: "Train " + trip, Stop: st.Name, Path: "/", Location: c.sched.Location}, nil
			}
		}
	}
	return Names{}, Mismatch
}

func (c *Caltrain) Live(trip, stop string, scheduledAt time.Time) (Live, bool) {
	s := c.state.Load()
	if s == nil || s.Stale || s.AsOf == nil || s.Stations[stop] == nil {
		return Live{}, false
	}
	for _, d := range s.Stations[stop].Departures {
		if d.Train != trip || !d.ScheduledAt.Equal(scheduledAt) {
			continue
		}
		if d.Provenance == merge.FromSchedule {
			return Live{}, false // 511 says nothing about this one
		}
		l := Live{AsOf: *s.AsOf, Source: s.Source}
		if d.Status != "cancelled" {
			l.ExpectedAt = d.ExpectedAt
			return l, true
		}
		l.Skipped = skipped(s.Trips[trip], stop, scheduledAt)
		l.Cancelled = !l.Skipped
		return l, true
	}
	return Live{}, false
}

// skipped is whether a departure the board calls cancelled is one stop left
// out of a run that goes on.
func skipped(v *merge.TripView, stop string, scheduledAt time.Time) bool {
	if v == nil || v.Status == "cancelled" {
		return false
	}
	for _, s := range v.Stops {
		if s.StationID == stop && s.ScheduledAt.Equal(scheduledAt) {
			return s.Status == "skipped"
		}
	}
	return false
}
