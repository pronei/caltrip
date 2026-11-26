// Package place works out where a train is along its line: from a reported
// position, between two stops by the operator's expected times, or
// approaching its next stop when the stop before is unknown. Everything here
// is pure arithmetic on a netdata.Line; Memory remembers each trip's stops.
package place

import (
	"math"
	"time"

	"github.com/pronei/caltrip/services/live/internal/netdata"
)

// ApproachSpeed (m/s) paces a trip seen with nothing else to pace it by: at
// its last stop, or with no stop after the next one listed. A start value.
const ApproachSpeed = 11.0

// hintSlackM: where a shape passes the same place twice, any pass within this
// of the nearest may win if it is nearer the hint.
const hintSlackM = 150.0

// Along is how far along l the point (lon, lat) is, and how far off the line
// it lies. hint is the train's last known alongM, or -1: where a shape passes
// the same street twice, the pass nearer hint wins.
func Along(l *netdata.Line, lon, lat, hint float64) (alongM, offM float64) {
	cum := l.Cum()
	if len(l.Shape) < 2 || len(cum) != len(l.Shape) {
		return 0, math.Inf(1)
	}
	rad := math.Pi / 180
	kx := math.Cos(lat*rad) * 6371008.8 * rad
	ky := 6371008.8 * rad
	px, py := lon*kx, lat*ky
	type cand struct{ along, off float64 }
	cands := make([]cand, 0, len(l.Shape)-1)
	best := math.Inf(1)
	for i := 0; i+1 < len(l.Shape); i++ {
		ax, ay := l.Shape[i][0]*kx, l.Shape[i][1]*ky
		bx, by := l.Shape[i+1][0]*kx, l.Shape[i+1][1]*ky
		dx, dy := bx-ax, by-ay
		t := 0.0
		if len2 := dx*dx + dy*dy; len2 > 0 {
			t = math.Max(0, math.Min(1, ((px-ax)*dx+(py-ay)*dy)/len2))
		}
		off := math.Hypot(px-ax-t*dx, py-ay-t*dy)
		c := cand{cum[i] + t*(cum[i+1]-cum[i]), off}
		cands = append(cands, c)
		best = math.Min(best, off)
	}
	pick := cand{off: math.Inf(1)}
	for _, c := range cands {
		if hint < 0 {
			if c.off < pick.off {
				pick = c
			}
			continue
		}
		if c.off > best+hintSlackM {
			continue
		}
		if math.IsInf(pick.off, 1) || math.Abs(c.along-hint) < math.Abs(pick.along-hint) {
			pick = c
		}
	}
	return pick.along, pick.off
}

// Between places a train with no reported position at now: the share of the
// time from prevAt to nextAt gone, of the way from prevM to nextM. Clamped:
// never before prevM, never past nextM. Times out of order (a feed's
// correction) give nextM.
func Between(prevM float64, prevAt time.Time, nextM float64, nextAt, now time.Time) float64 {
	span := nextAt.Sub(prevAt)
	if span <= 0 {
		return nextM
	}
	f := float64(now.Sub(prevAt)) / float64(span)
	f = math.Max(0, math.Min(1, f))
	return prevM + f*(nextM-prevM)
}

// Approach places a trip whose previous stop time is unknown: back from nextM
// by the time left at pace (seconds per metre), no further back than limitM
// (the stop before the next on the line, on the side the train comes from).
// pace <= 0 means ApproachSpeed. limitM == nextM (no stop before) gives nextM.
func Approach(nextM float64, nextAt, now time.Time, pace, limitM float64) float64 {
	if pace <= 0 {
		pace = 1 / ApproachSpeed
	}
	left := nextAt.Sub(now).Seconds()
	if left <= 0 || limitM == nextM {
		return nextM
	}
	back := left / pace
	if limitM < nextM {
		return math.Max(nextM-back, limitM)
	}
	return math.Min(nextM+back, limitM)
}
