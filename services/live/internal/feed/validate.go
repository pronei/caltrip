package feed

import (
	"errors"
	"fmt"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
)

// Limits on what a feed may claim before it is rejected.
const (
	MaxClockSkew = 5 * time.Minute // header timestamp ahead of our clock
	MaxAge       = time.Hour       // header timestamp behind our clock
)

// Trips is what validation needs from the schedule.
type Trips interface {
	KnownTrip(tripID string) bool
}

// Report says what validation kept and why it dropped the rest.
type Report struct {
	Timestamp    time.Time
	Entities     int
	Dropped      int
	UnknownTrips []string
}

// ErrRegressed means the feed is older than the last one accepted: 511 served
// a cached copy. It is rejected like any bad feed.
var ErrRegressed = errors.New("timestamp older than last accepted feed")

// Validate checks m and removes entities that cannot be joined to the
// schedule. The network kinds (regional and BART) have no schedule here: they
// are checked for their header and for entities of the right sort, positions
// inside the Bay, and nothing else. A feed is rejected outright if its header timestamp is missing,
// in the future, more than MaxAge old, older than lastGood, or if most of its
// trip-bearing entities name trips the loaded schedule does not have (a sign
// the schedule and the feed are out of step, not of a few added trains).
func Validate(m *gtfs.FeedMessage, k Kind, trips Trips, now, lastGood time.Time) (Report, error) {
	var r Report
	ts := m.GetHeader().GetTimestamp()
	if ts == 0 {
		return r, errors.New("header timestamp missing")
	}
	r.Timestamp = time.Unix(int64(ts), 0)
	switch {
	case r.Timestamp.After(now.Add(MaxClockSkew)):
		return r, fmt.Errorf("header timestamp %s is ahead of now (%s)", r.Timestamp.UTC().Format(time.RFC3339), now.UTC().Format(time.RFC3339))
	case now.Sub(r.Timestamp) > MaxAge:
		return r, fmt.Errorf("header timestamp %s is more than %s old", r.Timestamp.UTC().Format(time.RFC3339), MaxAge)
	case !lastGood.IsZero() && r.Timestamp.Before(lastGood):
		return r, ErrRegressed
	}
	if m.GetHeader().GetIncrementality() == gtfs.FeedHeader_DIFFERENTIAL {
		return r, errors.New("DIFFERENTIAL feeds are not supported")
	}

	r.Entities = len(m.Entity)
	kept := m.Entity[:0]
	withTrip, unknown := 0, 0
	for _, e := range m.Entity {
		if e.GetIsDeleted() {
			r.Dropped++
			continue
		}
		var td *gtfs.TripDescriptor
		switch k {
		case RegionalTripUpdates, BARTTripUpdates:
			if e.TripUpdate == nil {
				r.Dropped++
				continue
			}
		case RegionalVehiclePositions:
			if e.Vehicle == nil || !inBay(e.Vehicle.GetPosition()) {
				r.Dropped++
				continue
			}
		case TripUpdates:
			if e.TripUpdate == nil {
				r.Dropped++
				continue
			}
			td = e.TripUpdate.GetTrip()
		case VehiclePositions:
			if e.Vehicle == nil || !plausible(e.Vehicle.GetPosition()) {
				r.Dropped++
				continue
			}
			td = e.Vehicle.GetTrip()
		case ServiceAlerts:
			if e.Alert == nil {
				r.Dropped++
				continue
			}
		}
		if td != nil {
			withTrip++
			if id := td.GetTripId(); id == "" || !trips.KnownTrip(id) {
				if td.GetScheduleRelationship() != gtfs.TripDescriptor_ADDED {
					unknown++
				}
				r.UnknownTrips = append(r.UnknownTrips, td.GetTripId())
				r.Dropped++
				continue
			}
		}
		kept = append(kept, e)
	}
	m.Entity = kept
	if withTrip > 0 && unknown*2 > withTrip {
		return r, fmt.Errorf("%d of %d entities name trips missing from the schedule", unknown, withTrip)
	}
	return r, nil
}

// inBay is the map's area: lon -123.1 to -121.2, lat 36.9 to 38.3.
func inBay(p *gtfs.Position) bool {
	if p == nil {
		return false
	}
	lat, lon := p.GetLatitude(), p.GetLongitude()
	return lon >= -123.1 && lon <= -121.2 && lat >= 36.9 && lat <= 38.3
}

func plausible(p *gtfs.Position) bool {
	if p == nil {
		return false
	}
	lat, lon := p.GetLatitude(), p.GetLongitude()
	return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat == 0 && lon == 0)
}
