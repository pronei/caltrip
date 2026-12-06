package netview

import (
	"math"
	"sort"
	"strings"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/netdata"
	"github.com/pronei/caltrip/services/live/internal/place"
)

// forgetAfter: a trip not seen in this long is forgotten, with the stop it
// last left.
const forgetAfter = 10 * time.Minute

// Builder builds the views. It remembers, between builds, each trip's stops
// (to place a train between the stop it left and the next), each vehicle's
// last place along its line (to tell the passes of a doubled-back shape
// apart) and each BART trip's line. Not safe for concurrent use: the poller
// calls it under its lock.
type Builder struct {
	n   *netdata.Network
	tt  *netdata.Timetables
	mem *place.Memory
	now time.Time

	last   map[string]float64       // vehicle id → AlongM at the last build
	lineOf map[string]*netdata.Line // trip id → line, for a feed that names no route
}

func NewBuilder(n *netdata.Network, tt *netdata.Timetables) *Builder {
	if tt == nil {
		tt, _ = netdata.LoadTimetables("")
	}
	b := &Builder{n: n, tt: tt}
	b.Reset()
	return b
}

// Reset forgets everything remembered between builds (a replay looping back).
func (b *Builder) Reset() {
	b.mem = place.NewMemory()
	b.mem.Now = func() time.Time { return b.now }
	b.last = map[string]float64{}
	b.lineOf = map[string]*netdata.Line{}
}

func provenance(in Input) merge.Provenance {
	if in.Replay {
		return merge.FromIllustrative
	}
	return merge.FromLive
}

func source(in Input) string {
	if in.Replay {
		return "replay"
	}
	return "511"
}

func header(f *merge.Feed, in Input) merge.Header {
	h := merge.Header{Source: source(in), Stale: f.Stale(in.Now)}
	if f != nil {
		at := f.AsOf.UTC()
		h.AsOf = &at
	}
	return h
}

// routeLine is the line a regional route id runs on. A route written without
// its operator is tried with each operator's prefix.
func (b *Builder) routeLine(route string) (*netdata.Line, bool) {
	if l, ok := b.n.LineByRoute(route); ok {
		return l, true
	}
	if route == "" || strings.Contains(route, ":") {
		return nil, false
	}
	for _, s := range b.n.Systems() {
		for _, op := range b.n.Operators(s) {
			if l, ok := b.n.LineByRoute(op + ":" + route); ok {
				return l, true
			}
		}
	}
	return nil, false
}

// trim keeps only entities on a drawn line, before anything else reads the
// regional copies. A position with no route takes its trip's. It is
// idempotent, so the held copies are trimmed once and then left alone.
func (b *Builder) trim(in Input) {
	routes := map[string]string{}
	if in.RegionalTrips != nil {
		for _, e := range in.RegionalTrips.Msg.GetEntity() {
			if tu := e.GetTripUpdate(); tu != nil {
				routes[tu.GetTrip().GetTripId()] = tu.GetTrip().GetRouteId()
			}
		}
		feed.Keep(in.RegionalTrips.Msg, func(r string) bool { _, ok := b.routeLine(r); return ok })
	}
	if in.RegionalVehicles != nil {
		for _, e := range in.RegionalVehicles.Msg.GetEntity() {
			if v := e.GetVehicle(); v != nil && v.GetTrip() != nil && v.GetTrip().GetRouteId() == "" {
				if r := routes[v.GetTrip().GetTripId()]; r != "" {
					v.Trip.RouteId = &r
				}
			}
		}
		feed.Keep(in.RegionalVehicles.Msg, func(r string) bool { _, ok := b.routeLine(r); return ok })
	}
}

// Network builds the network view.
func (b *Builder) Network(in Input) *NetworkView {
	b.now = in.Now
	b.trim(in)
	v := &NetworkView{Header: header(in.RegionalVehicles, in), EverySeconds: in.Every.Seconds(), Systems: []SystemStatus{}, Vehicles: []Vehicle{}}
	last := map[string]float64{}
	seenTrips := map[string]bool{}
	for _, sys := range b.n.Systems() {
		st := SystemStatus{System: sys, Feed: "511", Positions: in.Positions[sys], Note: in.Notes[sys], EverySeconds: in.Intervals[sys].Seconds()}
		if st.Positions == "" {
			st.Positions = PositionsNone
		}
		var f *merge.Feed
		var vs []Vehicle
		switch {
		case sys == "caltrain":
			st.Positions = PositionsReported
			if in.Caltrain != nil && in.Caltrain.Vehicles != nil {
				h := in.Caltrain.Vehicles.Header
				st.AsOf, st.Stale = h.AsOf, h.Stale
			} else {
				st.Stale = true
			}
			if !st.Stale {
				vs, st.Unplaced = b.caltrain(in)
			}
		case sys == "bart":
			st.Feed = "bart"
			f = in.BARTTrips
		case st.Positions == PositionsReported:
			f = in.RegionalVehicles
		case st.Positions == PositionsEstimated:
			f = in.RegionalTrips
		}
		if in.Replay {
			st.Feed = "replay"
		}
		switch {
		case sys == "caltrain":
		case st.Positions == PositionsNone:
			if st.Note == "" {
				st.Note = NoLiveData
			}
		default:
			if f != nil {
				at := f.AsOf.UTC()
				st.AsOf = &at
			}
			st.Stale = f.Stale(in.Now)
			if st.Stale {
				break
			}
			if st.Positions == PositionsReported {
				var trips *merge.Feed
				if in.RegionalTrips != nil && !in.RegionalTrips.Stale(in.Now) {
					trips = in.RegionalTrips
				}
				vs, st.Unplaced = b.reported(sys, f, trips, in, last, seenTrips)
			} else {
				vs, st.Unplaced = b.estimated(sys, f, in, seenTrips)
			}
		}
		if st.Stale && st.Note == "" {
			st.Note = NoLiveData
		}
		st.Vehicles = len(vs)
		if st.Vehicles == 0 && hasTimetable(sys) {
			// Nothing running: the earliest timetabled departure after the view's clock, from any of its stations.
			if d, ok := b.tt.First(sys, in.Now); ok {
				at := d.At.UTC()
				st.NextAt = &at
			}
		}
		v.Systems = append(v.Systems, st)
		v.Vehicles = append(v.Vehicles, vs...)
	}
	sort.Slice(v.Vehicles, func(i, j int) bool { return v.Vehicles[i].ID < v.Vehicles[j].ID })
	for _, x := range v.Vehicles {
		last[x.ID] = x.AlongM
	}
	b.last = last
	for trip := range b.lineOf {
		if !seenTrips[trip] {
			delete(b.lineOf, trip)
		}
	}
	b.mem.Forget(in.Now.Add(-forgetAfter))
	return v
}

var serviceLabel = map[string]string{
	"express": "Express", "limited": "Limited", "local": "Local", "weekend": "Weekend Local", "south-county": "South County",
}

func round(m float64) float64 { return math.Round(m*10) / 10 }

func (b *Builder) stationName(id string) string {
	if s, ok := b.n.Station(id); ok {
		return s.Name
	}
	return ""
}

// caltrain places Caltrain's trains from the merged state: the line's
// distance at the first station of Between plus Fraction of the way to the
// second.
func (b *Builder) caltrain(in Input) (out []Vehicle, unplaced int) {
	lines := b.n.Lines("caltrain")
	if len(lines) == 0 {
		return nil, 0
	}
	l := lines[0]
	for _, p := range in.Caltrain.Positions {
		a, _, okA := b.n.StopOn(l, p.Between[0])
		z, _, okZ := b.n.StopOn(l, p.Between[1])
		if !okA || !okZ {
			unplaced++
			continue
		}
		v := Vehicle{
			ID: p.Train, System: "caltrain", Line: l.ID, AlongM: round(a.AlongM + p.Fraction*(z.AlongM-a.AlongM)),
			AsOf: p.AsOf.UTC(), Source: SourceReported, Provenance: p.Provenance,
		}
		switch {
		case p.Provenance == merge.FromSchedule:
			v.Source = SourceTimetable
		case p.Estimated != "":
			v.Source = SourceEstimated
		}
		if p.Between[0] == p.Between[1] {
			v.Standing = p.Between[0]
			v.Reverse = p.Direction == "nb"
		} else {
			v.Reverse = z.AlongM < a.AlongM
		}
		v.Label = strings.TrimSpace(serviceLabel[p.Service] + " " + p.Train)
		if t := in.Caltrain.Trips[p.Train]; t != nil && len(t.Stops) > 0 {
			v.Destination = b.stationName(t.Stops[len(t.Stops)-1].StationID)
			next := -1
			for i, s := range t.Stops {
				if s.Status == "upcoming" {
					next = i
					break
				}
			}
			at := func(s merge.TripStop) time.Time {
				if s.ExpectedAt != nil {
					return s.ExpectedAt.UTC()
				}
				return s.ScheduledAt.UTC()
			}
			if next >= 0 {
				if st, _, ok := b.n.StopOn(l, t.Stops[next].StationID); ok {
					v.Next = &StopAt{Station: st.Station, AlongM: st.AlongM, At: at(t.Stops[next])}
				}
				for i := next - 1; i >= 0; i-- {
					if t.Stops[i].Status != "departed" {
						continue
					}
					if st, _, ok := b.n.StopOn(l, t.Stops[i].StationID); ok {
						v.Prev = &StopAt{Station: st.Station, AlongM: st.AlongM, At: at(t.Stops[i])}
					}
					break
				}
			}
		}
		out = append(out, v)
	}
	return out, unplaced
}

// stopTime is one stop of a trip update: its station ("" when the network
// doesn't know the stop) and the operator's expected arrival and departure.
type stopTime struct {
	station  string
	arr, dep time.Time
}

func (b *Builder) stopTimes(sys string, tu *gtfs.TripUpdate) []stopTime {
	var out []stopTime
	ops := b.n.Operators(sys)
	for _, u := range tu.GetStopTimeUpdate() {
		if u.GetScheduleRelationship() == gtfs.TripUpdate_StopTimeUpdate_SKIPPED {
			continue
		}
		arr, dep := u.GetArrival().GetTime(), u.GetDeparture().GetTime()
		if arr == 0 {
			arr = dep
		}
		if dep == 0 {
			dep = arr
		}
		if arr == 0 {
			continue
		}
		id := u.GetStopId()
		s, ok := b.n.StationIn(sys, id)
		for _, op := range ops {
			if ok {
				break
			}
			s, ok = b.n.StationIn(sys, strings.TrimPrefix(id, op+":"))
		}
		st := stopTime{arr: time.Unix(arr, 0), dep: time.Unix(dep, 0)}
		if ok {
			st.station = s.ID
		}
		out = append(out, st)
	}
	return out
}

// upcoming is the stops not yet left at `at`.
func upcoming(all []stopTime, at time.Time) []stopTime {
	for i, s := range all {
		if s.dep.After(at) {
			return all[i:]
		}
	}
	return nil
}

func known(ss []stopTime) []stopTime {
	var out []stopTime
	for _, s := range ss {
		if s.station != "" {
			out = append(out, s)
		}
	}
	return out
}

// observe tells the memory a trip's upcoming stops and returns the stop it
// last left, if that is on l.
func (b *Builder) observe(id string, up []stopTime, l *netdata.Line) (*StopAt, bool) {
	list := make([]place.StopTime, 0, len(up))
	for _, s := range up {
		list = append(list, place.StopTime{Station: s.station, At: s.dep})
	}
	left, ok := b.mem.Observe(id, list)
	if !ok {
		return nil, false
	}
	st, _, on := b.n.StopOn(l, left.Station)
	if !on {
		return nil, false
	}
	return &StopAt{Station: st.Station, AlongM: st.AlongM, At: left.At.UTC()}, true
}

// estimated places each trip of a system whose feed gives expected stop times
// only (BART's own, or a regional operator with no positions): between the
// stop it left and the next by the time gone, or, for a trip not yet seen to
// leave a stop, approaching its next stop at the pace of the segment after.
// Placed as of the feed's time.
func (b *Builder) estimated(sys string, f *merge.Feed, in Input, seen map[string]bool) (out []Vehicle, unplaced int) {
	at := f.AsOf
	for _, e := range f.Msg.GetEntity() {
		tu := e.GetTripUpdate()
		if tu == nil {
			continue
		}
		trip := tu.GetTrip().GetTripId()
		if trip == "" {
			trip = e.GetId()
		}
		id := sys + ":" + trip
		all := b.stopTimes(sys, tu)
		up := upcoming(all, at)
		if len(up) == 0 {
			continue // finished
		}
		if up[0].station == "" {
			unplaced++ // its next stop isn't one the network knows
			continue
		}
		up = known(up)
		l := b.lineFor(sys, trip, tu.GetTrip().GetRouteId(), known(all), up)
		if l == nil {
			unplaced++
			continue
		}
		seen[trip] = true
		next := up[0]
		ns, ni, ok := b.n.StopOn(l, next.station)
		if !ok {
			unplaced++
			continue
		}
		var later *netdata.Stop
		var laterAt time.Time
		for _, s := range up[1:] {
			if st, _, ok := b.n.StopOn(l, s.station); ok && s.station != next.station {
				later, laterAt = &st, s.arr
				break
			}
		}
		prev, hasPrev := b.observe(id, up, l)
		if hasPrev && prev.Station == next.station {
			prev, hasPrev = nil, false
		}
		// A stop the feed still lists as passed is the stop the train left, even on a trip's first sight.
		if !hasPrev {
			if passed := known(all[:len(all)-len(upcoming(all, at))]); len(passed) > 0 {
				p := passed[len(passed)-1]
				if st, _, on := b.n.StopOn(l, p.station); on && p.station != next.station {
					prev, hasPrev = &StopAt{Station: st.Station, AlongM: st.AlongM, At: p.dep.UTC()}, true
				}
			}
		}
		v := Vehicle{ID: id, System: sys, Line: l.ID, AsOf: at.UTC(), Source: SourceEstimated, Provenance: provenance(in),
			Next:        &StopAt{Station: ns.Station, AlongM: ns.AlongM, At: next.arr.UTC()},
			Destination: b.stationName(up[len(up)-1].station)}
		switch {
		case hasPrev:
			v.Reverse = ns.AlongM < prev.AlongM
		case later != nil:
			v.Reverse = later.AlongM < ns.AlongM
		}
		if hasPrev {
			v.Prev = prev
		}
		switch {
		case !next.arr.After(at):
			v.Standing, v.AlongM = ns.Station, ns.AlongM
		case hasPrev:
			v.AlongM = place.Between(prev.AlongM, prev.At, ns.AlongM, next.arr, at)
		case later == nil:
			// One stop and no stop left: no way to tell which way it comes from. Not placed.
			continue
		default:
			pace := 0.0
			if later != nil {
				if d := math.Abs(later.AlongM - ns.AlongM); d > 0 {
					if s := laterAt.Sub(next.dep).Seconds(); s > 0 {
						pace = s / d
					}
				}
			}
			limit := ns.AlongM
			if !v.Reverse && ni > 0 {
				limit = l.Stops[ni-1].AlongM
			}
			if v.Reverse && ni+1 < len(l.Stops) {
				limit = l.Stops[ni+1].AlongM
			}
			// Only a train inside the segment before its next stop can be placed: one that would sit
			// further back hasn't left the stop before (often a trip that hasn't started: BART lists
			// them up to 90 min ahead), and nothing says where it is. Not placed.
			if pace <= 0 {
				pace = 1 / place.ApproachSpeed
			}
			if limit == ns.AlongM || next.arr.Sub(at).Seconds()/pace > math.Abs(ns.AlongM-limit) {
				continue
			}
			v.AlongM = place.Approach(ns.AlongM, next.arr, at, pace, limit)
		}
		v.AlongM = round(math.Max(0, math.Min(l.LengthM, v.AlongM)))
		out = append(out, v)
	}
	return out, unplaced
}

// lineFor is the trip's line: its route's, else (BART's own feed names none)
// the line holding its stations, kept for the trip once found.
func (b *Builder) lineFor(sys, trip, route string, all, up []stopTime) *netdata.Line {
	if route != "" {
		if l, ok := b.routeLine(route); ok && l.System == sys {
			return l
		}
		return nil
	}
	if l := b.lineOf[trip]; l != nil {
		return l
	}
	for _, list := range [][]stopTime{all, up} {
		var stations []string
		for _, s := range list {
			if len(stations) == 0 || stations[len(stations)-1] != s.station {
				stations = append(stations, s.station)
			}
		}
		if l, ok := b.n.LineFor(sys, stations); ok {
			b.lineOf[trip] = l
			return l
		}
	}
	return nil
}

// reported places each position of a system whose operator reports them,
// on its route's line; its next stop from the same trip's update, where
// there is one.
func (b *Builder) reported(sys string, f, trips *merge.Feed, in Input, last map[string]float64, seen map[string]bool) (out []Vehicle, unplaced int) {
	updates := map[string]*gtfs.TripUpdate{}
	if trips != nil {
		for _, e := range trips.Msg.GetEntity() {
			if tu := e.GetTripUpdate(); tu != nil {
				updates[tu.GetTrip().GetTripId()] = tu
			}
		}
	}
	for _, e := range f.Msg.GetEntity() {
		vp := e.GetVehicle()
		if vp == nil {
			continue
		}
		l, ok := b.routeLine(vp.GetTrip().GetRouteId())
		if !ok || l.System != sys {
			continue
		}
		trip := vp.GetTrip().GetTripId()
		if trip == "" {
			trip = vp.GetVehicle().GetId()
		}
		if trip == "" {
			trip = e.GetId()
		}
		id := sys + ":" + trip
		hint, ok := b.last[id]
		if !ok {
			hint = -1
		}
		p := vp.GetPosition()
		along, off := place.Along(l, float64(p.GetLongitude()), float64(p.GetLatitude()), hint)
		if off > OffLineMax {
			unplaced++
			continue
		}
		at := f.AsOf
		if vp.GetTimestamp() != 0 {
			at = time.Unix(int64(vp.GetTimestamp()), 0)
		}
		seen[trip] = true
		v := Vehicle{ID: id, System: sys, Line: l.ID, AlongM: along, AsOf: at.UTC(), Source: SourceReported, Provenance: provenance(in)}
		if vp.GetCurrentStatus() == gtfs.VehiclePosition_STOPPED_AT {
			if s, ok := b.n.StationIn(sys, vp.GetStopId()); ok {
				if st, _, on := b.n.StopOn(l, s.ID); on {
					v.Standing, v.AlongM = st.Station, st.AlongM
				}
			}
		}
		if tu := updates[vp.GetTrip().GetTripId()]; tu != nil {
			up := known(upcoming(b.stopTimes(sys, tu), at))
			for _, s := range up {
				if st, _, on := b.n.StopOn(l, s.station); on {
					v.Next = &StopAt{Station: st.Station, AlongM: st.AlongM, At: s.arr.UTC()}
					break
				}
			}
			if len(up) > 0 {
				v.Destination = b.stationName(up[len(up)-1].station)
				if prev, ok := b.observe(id, up, l); ok && (v.Next == nil || prev.Station != v.Next.Station) {
					v.Prev = prev
				}
			}
		}
		switch {
		case v.Next != nil && math.Abs(v.Next.AlongM-v.AlongM) > 1:
			v.Reverse = v.Next.AlongM < v.AlongM
		case v.Prev != nil && math.Abs(v.Prev.AlongM-v.AlongM) > 1:
			v.Reverse = v.Prev.AlongM > v.AlongM
		case hint >= 0 && math.Abs(hint-v.AlongM) > 1:
			v.Reverse = v.AlongM < hint
		}
		v.AlongM = round(math.Max(0, math.Min(l.LengthM, v.AlongM)))
		out = append(out, v)
	}
	return out, unplaced
}

// Trim drops, as a regional copy is accepted, every entity not on a drawn
// line, and reports how many it kept and dropped. A position with no route is
// kept for now: Network gives it its trip's route, or drops it then.
func (b *Builder) Trim(k feed.Kind, m *gtfs.FeedMessage) (kept, dropped int) {
	drawn := func(r string) bool { _, ok := b.routeLine(r); return ok }
	if k == feed.RegionalVehiclePositions {
		return feed.Keep(m, func(r string) bool { return r == "" || drawn(r) })
	}
	return feed.Keep(m, drawn)
}
