package place

import (
	"sync"
	"time"
)

// StopTime is a stop and the time the operator expects the train there.
type StopTime struct {
	Station string
	At      time.Time
}

// Memory remembers each trip's last expected time at each of its upcoming
// stops, so that when a stop drops off the front of the operator's list (the
// train has left it) the service still knows when that was. It is what places
// a train between two stops for a system with no timetable here.
type Memory struct {
	// Now stamps each Observe for Forget. NewMemory sets time.Now; a replay
	// sets its own clock.
	Now func() time.Time

	mu    sync.Mutex
	trips map[string]*tripMemory
}

type tripMemory struct {
	upcoming []StopTime // as last observed
	left     StopTime   // the stop most recently dropped off the front
	hasLeft  bool
	seen     time.Time
}

func NewMemory() *Memory {
	return &Memory{Now: time.Now, trips: map[string]*tripMemory{}}
}

// Observe records a trip's current list of expected stop times and returns
// the stop that has most recently dropped off the front of it (the stop the
// train has left) with the last time the operator expected it there; ok is
// false until one has.
func (m *Memory) Observe(trip string, upcoming []StopTime) (left StopTime, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t := m.trips[trip]
	if t == nil {
		t = &tripMemory{}
		m.trips[trip] = t
	}
	t.seen = m.Now()
	still := make(map[string]bool, len(upcoming))
	for _, s := range upcoming {
		still[s.Station] = true
	}
	// Stops at the front of the last list that are gone now were passed; the
	// last of them is the one the train left.
	for _, s := range t.upcoming {
		if still[s.Station] {
			break
		}
		t.left, t.hasLeft = s, true
	}
	t.upcoming = append(t.upcoming[:0], upcoming...)
	return t.left, t.hasLeft
}

// Forget drops trips not observed since seenBefore.
func (m *Memory) Forget(seenBefore time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for id, t := range m.trips {
		if t.seen.Before(seenBefore) {
			delete(m.trips, id)
		}
	}
}

// Len is how many trips are remembered.
func (m *Memory) Len() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.trips)
}
