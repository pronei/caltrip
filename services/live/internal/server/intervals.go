package server

import (
	"math"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
)

// Intervals is how often each feed is polled; 0 switches a feed off. Each
// poll of a 511 feed costs one request, and 511 allows 60 an hour per key, so
// the feeds share that budget by how fast they change. BART's own feed costs
// 511 nothing.
type Intervals map[feed.Kind]time.Duration

// AllKinds are Caltrain's three feeds and the three network feeds.
var AllKinds = append(append([]feed.Kind{}, feed.Kinds...), feed.NetworkKinds...)

// RegionalMax is the slowest the regional feeds are polled before they are
// switched off: older positions than this are no use to the map.
const RegionalMax = 10 * time.Minute

// DefaultIntervals: Caltrain's trip updates every 45 s, positions every 60 s,
// alerts every 5 min (80 + 60 + 12 = 152 an hour); 511's regional positions
// every 60 s and trip updates every 150 s (60 + 24 = 84 an hour); BART's own
// feed every 30 s (free). 236 requests an hour to 511.
//
// The poller spreads them across the authorized keys in round-robin, so each
// key's rate is total/N. Quota(N, 60) is 0.9 of what N keys allow; FitQuota
// fits the intervals inside it (see FitQuota for the order). The per-key
// limiter is the hard backstop either way.
func DefaultIntervals() Intervals {
	return Intervals{
		feed.TripUpdates:              45 * time.Second,
		feed.VehiclePositions:         60 * time.Second,
		feed.ServiceAlerts:            5 * time.Minute,
		feed.RegionalVehiclePositions: 60 * time.Second,
		feed.RegionalTripUpdates:      150 * time.Second,
		feed.BARTTripUpdates:          30 * time.Second,
	}
}

// Same polls every feed at one interval (a replay, or POLL_INTERVAL).
func Same(every time.Duration) Intervals {
	out := Intervals{}
	for _, k := range AllKinds {
		out[k] = every
	}
	return out
}

// Quota is the hourly budget for usable keys of perKey each: 0.9 of what they
// allow, so the first poll and the tickers' phase never meet the limit (#153).
func Quota(usableKeys, perKey int) int {
	return int(math.Floor(0.9 * float64(usableKeys*perKey)))
}

func cost(iv Intervals, kinds []feed.Kind) float64 {
	n := 0.0
	for _, k := range kinds {
		if d := iv[k]; d > 0 && k.Costs511() {
			n += float64(time.Hour) / float64(d)
		}
	}
	return n
}

// RequestsPerHour is what polling at these intervals costs 511.
func (iv Intervals) RequestsPerHour() float64 { return cost(iv, AllKinds) }

func stretch(d time.Duration, scale float64) time.Duration {
	return time.Duration(math.Ceil(d.Seconds()*scale)) * time.Second
}

// FitQuota fits the intervals inside quota requests an hour, and reports
// whether it changed anything. A quota of 0 or less means no limit. In order:
//
//  1. If everything fits, nothing changes.
//  2. Caltrain's three keep their pace and the two regional feeds are
//     stretched by one factor (rounded up to whole seconds) to fit what is
//     left.
//  3. If that would put either regional feed past RegionalMax, both are
//     switched off (0): their systems say "No live data right now".
//  4. If Caltrain's three alone don't fit, they are stretched by one factor,
//     and the regional feeds are off.
//
// BART's own feed costs nothing and is never changed. The cure for a tight
// quota is a bigger one from 511, never a request that hides which key sent it.
func (iv Intervals) FitQuota(quota int) (Intervals, bool) {
	total := iv.RequestsPerHour()
	if quota <= 0 || total <= float64(quota) {
		return iv, false
	}
	out := Intervals{}
	for k, d := range iv {
		out[k] = d
	}
	regional := []feed.Kind{feed.RegionalVehiclePositions, feed.RegionalTripUpdates}
	caltrain := cost(iv, feed.Kinds)
	left := float64(quota) - caltrain
	if left > 0 {
		scale := cost(iv, regional) / left
		off := false
		for _, k := range regional {
			if iv[k] > 0 {
				out[k] = stretch(iv[k], scale)
				off = off || out[k] > RegionalMax
			}
		}
		if !off {
			return out, true
		}
	}
	for _, k := range regional {
		out[k] = 0
	}
	if caltrain > float64(quota) {
		scale := caltrain / float64(quota)
		for _, k := range feed.Kinds {
			if iv[k] > 0 {
				out[k] = stretch(iv[k], scale)
			}
		}
	}
	return out, true
}
