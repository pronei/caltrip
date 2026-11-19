package server

import (
	"math"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
)

// Intervals is how often each feed is polled. Each poll of a feed costs one
// 511 request, and 511 allows 60 an hour per key, so the feeds share that
// budget by how fast they change: trip updates (delays, the times riders
// read) most often, alerts least.
type Intervals map[feed.Kind]time.Duration

// DefaultIntervals: trip updates every 45 s, vehicle positions every 60 s,
// alerts every 5 min. That is 80 + 60 + 12 = 152 requests an hour.
//
// These spend the budget of several authorized keys. The poller spreads each
// feed's polls evenly across the N keys in round-robin, so each key's rate is
// total/N. With the default PER_KEY_PER_HOUR=60, N keys give a budget of N×60;
// 152/hr fits inside ~0.9 of that from N=3 up (3 keys: 180 budget, 162 is 0.9
// of it, each key does ~51/hr — comfortably under 60). With a single key
// QUOTA_PER_HOUR defaults to 60, so FitQuota stretches these back down to fit
// one key's limit, as before. The per-key limiter is the hard backstop either
// way.
func DefaultIntervals() Intervals {
	return Intervals{
		feed.TripUpdates:      45 * time.Second,
		feed.VehiclePositions: 60 * time.Second,
		feed.ServiceAlerts:    5 * time.Minute,
	}
}

// Same polls every feed at one interval (a replay, or POLL_INTERVAL).
func Same(every time.Duration) Intervals {
	out := Intervals{}
	for _, k := range feed.Kinds {
		out[k] = every
	}
	return out
}

// RequestsPerHour is what polling at these intervals costs.
func (iv Intervals) RequestsPerHour() float64 {
	n := 0.0
	for _, k := range feed.Kinds {
		if d := iv[k]; d > 0 {
			n += float64(time.Hour) / float64(d)
		}
	}
	return n
}

// FitQuota stretches every interval by the same factor (rounded up to whole
// seconds) when the polls would cost more than quota requests an hour, and
// reports whether it did. A quota of 0 or less means no limit. The cure for a
// tight quota is a bigger one from 511, never a second key.
func (iv Intervals) FitQuota(quota int) (Intervals, bool) {
	cost := iv.RequestsPerHour()
	if quota <= 0 || cost <= float64(quota) {
		return iv, false
	}
	scale := cost / float64(quota)
	out := Intervals{}
	for k, d := range iv {
		out[k] = time.Duration(math.Ceil(d.Seconds()*scale)) * time.Second
	}
	return out, true
}
