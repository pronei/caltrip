package merge

import (
	"math"
	"sort"
	"strings"
	"time"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"

	"github.com/pronei/caltrip/services/live/internal/schedule"
)

const (
	// StaleAfter is the grace past a feed's poll interval: a feed is stale
	// once its copy is older than the interval plus this, i.e. a poll is
	// overdue by 90 s or more (Feed.Stale).
	StaleAfter = 90 * time.Second
	// The departures window per station, around now.
	WindowBack  = 45 * time.Minute
	WindowAhead = 4 * time.Hour
	// Yesterday's run counts as under way until this long after its last
	// arrival (expected, when 511 has one).
	runLeadOut = 60 * time.Minute
	// Realtime about a trip is applied to the run nearest now, if that run is
	// within this distance of now.
	maxRunGap = 6 * time.Hour
	// A train whose reported position is this close to a station, before its
	// expected departure, is boarding there.
	boardingRadiusM = 300
	boardingAhead   = 5 * time.Minute
	// A live expected departure this far in the past means the train has left
	// even if 511 still lists the stop.
	departedGrace = 2 * time.Minute
	// 511's reported point contradicts its stop updates only when it is this
	// far from the stop it is on the wrong side of: a train standing at a
	// platform is often reported a little short of or past the station's point.
	contradictRadiusM = 500
	// Stop times this much older than a fix can't contradict it (#155): the
	// train has moved on since they were published.
	contradictMaxLag = 90 * time.Second
)

// EstimatedFromStopTimes marks a position the service placed from 511's
// expected stop times because 511's reported point contradicted them.
const EstimatedFromStopTimes = "stop-times"

// Feed is the last good copy of one decoded feed.
type Feed struct {
	Msg      *gtfs.FeedMessage
	AsOf     time.Time
	Rejected bool // the most recent poll of this feed was rejected
	// Every is how often the feed is polled. Its copy is expected to be up to
	// that old just before the next poll, so it is only stale past Every +
	// StaleAfter. Zero (tests, one-off merges) means StaleAfter alone.
	Every time.Duration
}

// Stale reports whether a feed can no longer be shown as current at now:
// missing, its last poll rejected, or older than its poll interval allows.
func (f *Feed) Stale(now time.Time) bool {
	return f == nil || f.Rejected || now.Sub(f.AsOf) > f.Every+StaleAfter
}

type Input struct {
	Now    time.Time
	Replay bool
	// nil until the first good copy of each feed arrives
	Trips, Vehicles, Alerts *Feed
}

type merger struct {
	s     *schedule.Schedule
	in    Input
	live  Provenance
	today time.Time
	tu    map[string]*gtfs.TripUpdate
	vp    map[string]*gtfs.VehiclePosition
	// rt is the run each trip 511 reports refers to, by train (assign).
	rt map[*schedule.Train]rtRun
}

// rtRun is the run 511's realtime under one feed trip id refers to.
type rtRun struct {
	id  string    // the trip id 511 names it by
	day time.Time // the run's service day
}

// Merge computes the full state for one poll.
func Merge(s *schedule.Schedule, in Input) *State {
	m := &merger{s: s, in: in, live: FromLive, today: s.ServiceDay(in.Now),
		tu: map[string]*gtfs.TripUpdate{}, vp: map[string]*gtfs.VehiclePosition{}, rt: map[*schedule.Train]rtRun{}}
	if in.Replay {
		m.live = FromIllustrative
	}
	if in.Trips != nil {
		for _, e := range in.Trips.Msg.GetEntity() {
			if tu := e.GetTripUpdate(); tu != nil {
				m.tu[tu.GetTrip().GetTripId()] = tu
			}
		}
	}
	if in.Vehicles != nil {
		for _, e := range in.Vehicles.Msg.GetEntity() {
			if v := e.GetVehicle(); v != nil {
				m.vp[v.GetTrip().GetTripId()] = v
			}
		}
	}
	m.assign()

	// Staleness is judged per feed: station and trip times come from trip
	// updates, so their header follows that feed; the map's follows vehicle
	// positions, and the line's alerts follow service alerts. Alerts (polled
	// least often) don't hold a board back; /healthz reports every feed. The
	// alerts a station or trip view carries say how fresh they are on their
	// own (#158).
	st := &State{Header: m.header(in.Trips), Stations: map[string]*StationView{}, Trips: map[string]*TripView{}}
	st.Alerts = m.alerts()
	st.Line = &AlertsView{Header: m.header(in.Alerts), Alerts: append([]Alert{}, st.Alerts...)}
	af := AlertsFreshness{AlertsAsOf: st.Line.AsOf, AlertsStale: st.Line.Stale}

	// Runs on yesterday, today and tomorrow cover every departure in the
	// window, including trains that run past midnight.
	var runs []*run
	for _, t := range s.Trains {
		for _, d := range []time.Time{m.today.AddDate(0, 0, -1), m.today, m.today.AddDate(0, 0, 1)} {
			if s.RunsOn(t, d) {
				runs = append(runs, m.buildRun(t, d))
			}
		}
	}

	for _, r := range runs {
		if r.vp != nil {
			if p := m.position(r); p != nil {
				st.Positions = append(st.Positions, *p)
			}
		}
	}
	sort.Slice(st.Positions, func(i, j int) bool { return trainLess(st.Positions[i].Train, st.Positions[j].Train) })
	st.Vehicles = &VehiclesView{Header: m.header(in.Vehicles), Vehicles: append([]VehiclePosition{}, st.Positions...)}

	for _, station := range s.Stations {
		st.Stations[station.ID] = m.stationView(station.ID, runs, st.Alerts, st.Header, af)
	}
	for _, n := range s.Numbers() {
		st.Trips[n] = m.tripView(m.pick(s.TrainsByNumber(n), runs), runs, st.Alerts, st.Header, af)
	}
	return st
}

// header is a view's freshness, from the feed its values come from.
func (m *merger) header(f *Feed) Header {
	h := Header{Source: "511", Stale: f.Stale(m.in.Now)}
	if m.in.Replay {
		h.Source = "replay"
	}
	if f != nil {
		asOf := f.AsOf
		h.AsOf = &asOf
	}
	return h
}

// run is one train on one service day, with realtime folded in when the
// run is the one 511 is currently reporting.
type run struct {
	train     *schedule.Train
	day       time.Time
	cancelled bool
	stops     []stopInfo
	vp        *gtfs.VehiclePosition
	// vpContradicted: 511's reported point disagrees with its own stop
	// updates (contradicts), so it is neither served nor used for boarding.
	vpContradicted bool
	next           int // index of the first stop 511 still predicts, -1 if unknown
}

type stopInfo struct {
	arrive, depart time.Time // scheduled
	expected       *time.Time
	arrives        *time.Time // 511's own arrival event, when it sent one
	leaves         *time.Time // 511's own departure event, when it sent one
	delay          *int       // minutes
	passed         bool       // 511 no longer predicts it: the train has been there
	skipped        bool
	live           bool // 511 said something about this stop
}

// assign decides which run each trip 511 reports refers to (#208). 511
// names a trip by its GTFS trip_id, but on a holiday-modified day the run
// that is on can be a twin with the same train number and its own trip id
// ("M137", on a calendar with only added dates, while the weekday calendar
// removes the day), and 511 still says "137". So the candidates are the trip
// with that id and the twins 511 doesn't report under their own ids, and the
// run is the candidates' nearest now; the named trip wins a tie.
func (m *merger) assign() {
	for _, id := range m.feedTrips() {
		named, ok := m.s.TrainByTrip(id)
		if !ok {
			continue
		}
		var best *schedule.Train
		var bestDay time.Time
		bestGap := time.Duration(math.MaxInt64)
		for _, t := range m.s.TrainsByNumber(string(named.Number)) {
			if t != named && (m.tu[t.TripID] != nil || m.vp[t.TripID] != nil) {
				continue // 511 reports this twin itself
			}
			d, gap, ok := m.nearestRun(t, m.tu[id])
			if ok && (gap < bestGap || (gap == bestGap && t == named)) {
				best, bestDay, bestGap = t, d, gap
			}
		}
		if best != nil {
			m.rt[best] = rtRun{id: id, day: bestDay}
		}
	}
}

// feedTrips lists the trip ids in either feed, sorted so assign is stable.
func (m *merger) feedTrips() []string {
	seen := map[string]bool{}
	for id := range m.tu {
		seen[id] = true
	}
	for id := range m.vp {
		seen[id] = true
	}
	return keys(seen)
}

// nearestRun is the service day of t's run that realtime refers to, and how
// far that run is from now. 511 sends no start_date, and runs of one trip
// are a day apart, so it is the run nearest now: a train hours late, or
// cancelled hours ahead, still matches. A start_date in the feed, when
// present, wins.
func (m *merger) nearestRun(t *schedule.Train, tu *gtfs.TripUpdate) (time.Time, time.Duration, bool) {
	if sd := tu.GetTrip().GetStartDate(); sd != "" {
		if d, err := time.ParseInLocation("20060102", sd, m.s.Location); err == nil {
			return d, 0, m.s.RunsOn(t, d)
		}
	}
	var best time.Time
	bestGap := time.Duration(math.MaxInt64)
	for _, d := range []time.Time{m.today.AddDate(0, 0, -1), m.today, m.today.AddDate(0, 0, 1)} {
		if !m.s.RunsOn(t, d) {
			continue
		}
		_, first := m.s.StopTimes(t, 0, d)
		last, _ := m.s.StopTimes(t, len(t.Stops)-1, d)
		var gap time.Duration
		switch {
		case m.in.Now.Before(first):
			gap = first.Sub(m.in.Now)
		case m.in.Now.After(last):
			gap = m.in.Now.Sub(last)
		}
		if gap < bestGap {
			best, bestGap = d, gap
		}
	}
	return best, bestGap, bestGap <= maxRunGap
}

// lastAt is when the run reaches its terminus, expected if 511 says.
func (r *run) lastAt() time.Time {
	s := r.stops[len(r.stops)-1]
	if s.expected != nil {
		return *s.expected
	}
	return s.arrive
}

// underway: the run has started (or is about to) and has not long finished.
func (m *merger) underway(r *run) bool {
	return !m.in.Now.Before(r.stops[0].depart.Add(-time.Hour)) && m.in.Now.Before(r.lastAt().Add(runLeadOut))
}

func (m *merger) buildRun(t *schedule.Train, d time.Time) *run {
	r := &run{train: t, day: d, next: -1, stops: make([]stopInfo, len(t.Stops))}
	for i := range t.Stops {
		r.stops[i].arrive, r.stops[i].depart = m.s.StopTimes(t, i, d)
	}
	rt, ok := m.rt[t]
	if !ok || !rt.day.Equal(d) {
		return r
	}
	r.vp = m.vp[rt.id]
	tu := m.tu[rt.id]
	if tu == nil {
		return r
	}
	if tu.GetTrip().GetScheduleRelationship() == gtfs.TripDescriptor_CANCELED {
		r.cancelled = true
		for i := range r.stops {
			r.stops[i].live = true
		}
		return r
	}

	type upd struct {
		expected *time.Time
		arrives  *time.Time
		leaves   *time.Time
		delaySec *int64
		skipped  bool
	}
	byIdx := map[int]upd{}
	first := -1
	for _, u := range tu.GetStopTimeUpdate() {
		idx := -1
		if id, ok := m.s.StationForStop(u.GetStopId()); ok {
			idx = t.StopIndex(id)
		} else if u.GetStopId() == "" && u.GetStopSequence() > 0 && int(u.GetStopSequence()) <= len(t.Stops) {
			idx = int(u.GetStopSequence()) - 1
		}
		if idx < 0 {
			continue
		}
		var x upd
		x.skipped = u.GetScheduleRelationship() == gtfs.TripUpdate_StopTimeUpdate_SKIPPED
		if idx > 0 {
			x.arrives = m.eventTime(u.GetArrival())
		}
		x.leaves = m.eventTime(u.GetDeparture())
		// Compare like with like. Caltrain's timetable mostly publishes
		// arrival == departure, while 511 predicts a departure about a minute
		// after the arrival; measuring that departure against the timetable
		// would call every on-time train a minute late. So without a published
		// dwell, the arrival prediction is the one that matches the timetable.
		ev, sched := u.GetDeparture(), r.stops[idx].depart
		if !hasEvent(ev) || (r.stops[idx].arrive.Equal(r.stops[idx].depart) && hasEvent(u.GetArrival())) {
			ev, sched = u.GetArrival(), r.stops[idx].arrive
		}
		switch {
		case ev == nil:
		case ev.Time != nil && ev.GetTime() > 0:
			at := time.Unix(ev.GetTime(), 0).In(m.s.Location)
			x.expected = &at
			sec := int64(at.Sub(sched) / time.Second)
			x.delaySec = &sec
		case ev.Delay != nil:
			sec := int64(ev.GetDelay())
			x.delaySec = &sec
		}
		byIdx[idx] = x
		if first < 0 || idx < first {
			first = idx
		}
	}
	r.next = first

	var carry *int64
	if tu.Delay != nil {
		d := int64(tu.GetDelay())
		carry = &d
	}
	for i := range r.stops {
		s := &r.stops[i]
		if first >= 0 && i < first {
			s.passed, s.live = true, true
			continue
		}
		if x, ok := byIdx[i]; ok {
			s.skipped = x.skipped
			s.live = x.skipped
			if x.delaySec != nil {
				carry = x.delaySec
			}
			if !x.skipped {
				s.arrives, s.leaves = x.arrives, x.leaves
			}
			if x.expected != nil {
				s.expected, s.delay, s.live = x.expected, minutes(*x.delaySec), true
				continue
			}
		}
		if carry != nil {
			at := s.depart.Add(time.Duration(*carry) * time.Second)
			s.expected, s.delay, s.live = &at, minutes(*carry), true
		}
	}
	if r.vp != nil {
		r.vpContradicted = m.contradicts(r)
	}
	return r
}

// eventTime is an event's absolute time, or nil when 511 gave only a delay.
func (m *merger) eventTime(ev *gtfs.TripUpdate_StopTimeEvent) *time.Time {
	if ev == nil || ev.GetTime() <= 0 {
		return nil
	}
	at := time.Unix(ev.GetTime(), 0).In(m.s.Location)
	return &at
}

func hasEvent(ev *gtfs.TripUpdate_StopTimeEvent) bool {
	return ev != nil && (ev.GetTime() > 0 || ev.Delay != nil)
}

func minutes(sec int64) *int {
	v := int(math.Round(float64(sec) / 60))
	return &v
}

func (m *merger) prov(live bool) Provenance {
	if live {
		return m.live
	}
	return FromSchedule
}

func (m *merger) stationView(id string, runs []*run, alerts []Alert, h Header, af AlertsFreshness) *StationView {
	v := &StationView{Header: h, Station: id, Departures: []Departure{}, AlertsFreshness: af}
	lo, hi := m.in.Now.Add(-WindowBack), m.in.Now.Add(WindowAhead)
	trains, routes := map[string]bool{}, map[string]bool{}
	for _, r := range runs {
		i := r.train.StopIndex(id)
		if i < 0 || i == len(r.train.Stops)-1 { // nothing departs a terminus
			continue
		}
		s := r.stops[i]
		at := s.depart
		if s.expected != nil {
			at = *s.expected
		}
		if at.Before(lo) || at.After(hi) {
			continue
		}
		d := Departure{
			Train:        string(r.train.Number),
			Service:      r.train.Service,
			Direction:    r.train.Direction,
			Destination:  r.train.Stops[len(r.train.Stops)-1].StationID,
			Departs:      s.depart.Format("15:04"),
			ScheduledAt:  s.depart,
			ExpectedAt:   s.expected,
			ArrivesAt:    s.arrives,
			LeavesAt:     s.leaves,
			DelayMinutes: s.delay,
			Status:       m.departureStatus(r, i),
			Provenance:   m.prov(s.live),
		}
		v.Departures = append(v.Departures, d)
		trains[string(r.train.Number)] = true
		routes[r.train.Route] = true
	}
	sort.Slice(v.Departures, func(i, j int) bool {
		a, b := v.Departures[i], v.Departures[j]
		if !a.ScheduledAt.Equal(b.ScheduledAt) {
			return a.ScheduledAt.Before(b.ScheduledAt)
		}
		return trainLess(a.Train, b.Train)
	})
	v.Alerts = filterAlerts(alerts, func(a Alert) bool {
		return a.Affects.AgencyWide || has(a.Affects.StationIDs, id) ||
			hasAny(a.Affects.TrainNumbers, trains) || hasAny(a.Affects.RouteIDs, routes)
	})
	return v
}

func (m *merger) departureStatus(r *run, i int) string {
	s := r.stops[i]
	switch {
	case r.cancelled || s.skipped:
		return "cancelled"
	case s.passed:
		return "departed"
	}
	if s.expected != nil {
		// 511's position at the platform, with the stop still predicted, wins over the clock: a train held past its
		// expected time hasn't left (the Station view keeps it "At the platform").
		if r.vp != nil && !r.vpContradicted && r.next == i && !s.expected.After(m.in.Now.Add(boardingAhead)) {
			st, _ := m.s.Station(r.train.Stops[i].StationID)
			p := r.vp.GetPosition()
			if distanceM(float64(p.GetLatitude()), float64(p.GetLongitude()), st.Lat, st.Lon) <= boardingRadiusM {
				return "boarding"
			}
		}
		if s.expected.Before(m.in.Now.Add(-departedGrace)) {
			return "departed"
		}
		return "scheduled"
	}
	if s.depart.Before(m.in.Now) {
		return "departed"
	}
	return "scheduled"
}

// runFor picks the run a trip page shows: one still under way from
// yesterday, else today's, else the next day it runs within a week.
func (m *merger) runFor(t *schedule.Train, runs []*run) (*run, bool) {
	y := m.today.AddDate(0, 0, -1)
	for _, r := range runs {
		if r.train == t && r.day.Equal(y) && m.underway(r) {
			return r, true
		}
	}
	for i := 0; i <= 7; i++ {
		d := m.today.AddDate(0, 0, i)
		if !m.s.RunsOn(t, d) {
			continue
		}
		for _, r := range runs {
			if r.train == t && r.day.Equal(d) {
				return r, i == 0
			}
		}
		return m.buildRun(t, d), i == 0
	}
	return nil, false
}

// pick chooses which of the trains sharing a number (a regular trip and its
// holiday "M" twin) a trip page shows: the one runFor would show soonest.
func (m *merger) pick(ts []*schedule.Train, runs []*run) *schedule.Train {
	if len(ts) == 1 {
		return ts[0]
	}
	var best *schedule.Train
	var bestDay time.Time
	for _, t := range ts {
		r, _ := m.runFor(t, runs)
		if r == nil {
			continue
		}
		if best == nil || r.day.Before(bestDay) {
			best, bestDay = t, r.day
		}
	}
	if best == nil {
		return ts[0]
	}
	return best
}

func (m *merger) tripView(t *schedule.Train, runs []*run, alerts []Alert, h Header, af AlertsFreshness) *TripView {
	v := &TripView{Header: h, Train: string(t.Number), Service: t.Service, Direction: t.Direction, Status: "not-running", Stops: []TripStop{}, AlertsFreshness: af}
	stations := map[string]bool{}
	for _, s := range t.Stops {
		stations[s.StationID] = true
	}
	v.Alerts = filterAlerts(alerts, func(a Alert) bool {
		return a.Affects.AgencyWide || has(a.Affects.TrainNumbers, string(t.Number)) ||
			has(a.Affects.RouteIDs, t.Route) || hasAny(a.Affects.StationIDs, stations)
	})
	r, today := m.runFor(t, runs)
	if r == nil {
		return v
	}
	v.ServiceDate = r.day.Format("2006-01-02")
	v.RunsToday = today || (r.day.Before(m.today) && m.underway(r))
	for i, s := range r.stops {
		ts := TripStop{
			StationID:    t.Stops[i].StationID,
			Departs:      s.depart.Format("15:04"),
			ScheduledAt:  s.depart,
			ExpectedAt:   s.expected,
			DelayMinutes: s.delay,
			Provenance:   m.prov(s.live),
		}
		if !s.arrive.Equal(s.depart) {
			ts.Arrives = s.arrive.Format("15:04")
		}
		switch st := m.departureStatus(r, i); {
		case s.skipped:
			ts.Status = "skipped"
		case r.cancelled:
			ts.Status = "cancelled"
		case st == "departed":
			ts.Status = "departed"
		default:
			ts.Status = "upcoming"
		}
		v.Stops = append(v.Stops, ts)
	}
	if r.vp != nil {
		v.Position = m.position(r)
	}

	switch first, last := v.Stops[0].Status, v.Stops[len(v.Stops)-1].Status; {
	case r.cancelled:
		v.Status = "cancelled"
	case last == "departed":
		v.Status = "finished"
	case first == "departed":
		v.Status = "running"
	default:
		v.Status = "scheduled"
	}
	return v
}

// position places a vehicle between two of its stops: the segment 511 says
// it is on (the stop before the first one still predicted), or else the
// segment nearest the reported point. When the reported point contradicts
// 511's own stop updates, the train is placed from those stop times instead
// (estimate), or not at all if they can't place it.
func (m *merger) position(r *run) *VehiclePosition {
	if r.vpContradicted {
		return m.estimate(r)
	}
	p := r.vp.GetPosition()
	lat, lon := float64(p.GetLatitude()), float64(p.GetLongitude())
	stops := r.train.Stops
	seg, frac := -1, 0.0
	if r.next > 0 {
		alat, alon := m.coord(r, r.next-1)
		blat, blon := m.coord(r, r.next)
		seg, frac = r.next-1, project(lat, lon, alat, alon, blat, blon)
	} else {
		seg, frac = m.nearestSegment(r, lat, lon)
	}
	vp := &VehiclePosition{
		Train:      string(r.train.Number),
		Service:    r.train.Service,
		Direction:  r.train.Direction,
		Lat:        lat,
		Lon:        lon,
		Between:    [2]string{stops[seg].StationID, stops[seg+1].StationID},
		Fraction:   math.Round(frac*1000) / 1000,
		AsOf:       m.fixTime(r).UTC(),
		Provenance: m.live,
	}
	if p.Bearing != nil {
		b := p.GetBearing()
		vp.Bearing = &b
	}
	return vp
}

func (m *merger) coord(r *run, i int) (float64, float64) {
	st, _ := m.s.Station(r.train.Stops[i].StationID)
	return st.Lat, st.Lon
}

// nearestSegment is the segment of the run nearest (lat, lon), and where the
// point falls along it.
func (m *merger) nearestSegment(r *run, lat, lon float64) (seg int, frac float64) {
	seg, best := -1, math.Inf(1)
	for i := 0; i+1 < len(r.train.Stops); i++ {
		alat, alon := m.coord(r, i)
		blat, blon := m.coord(r, i+1)
		f := project(lat, lon, alat, alon, blat, blon)
		plat, plon := alat+(blat-alat)*f, alon+(blon-alon)*f
		if d := distanceM(lat, lon, plat, plon); d < best {
			best, seg, frac = d, i, f
		}
	}
	return seg, frac
}

// fixTime is when the vehicle reported its position: its own timestamp, else
// the vehicle-positions copy's.
func (m *merger) fixTime(r *run) time.Time {
	if r.vp.GetTimestamp() == 0 && m.in.Vehicles != nil {
		return m.in.Vehicles.AsOf
	}
	return time.Unix(int64(r.vp.GetTimestamp()), 0)
}

// stopTime is 511's time at stop i: its expected time, or for a stop 511 no
// longer lists (passed), the timetable's departure moved by 511's delay at the
// first stop it still predicts (the timetable's own when 511 gives no delay).
// ok is false when 511 says nothing about the stop, or it is skipped.
func (r *run) stopTime(i int) (time.Time, bool) {
	s := r.stops[i]
	switch {
	case s.skipped:
		return time.Time{}, false
	case s.expected != nil:
		return *s.expected, true
	case s.passed:
		if r.next >= 0 && r.stops[r.next].delay != nil {
			return s.depart.Add(time.Duration(*r.stops[r.next].delay) * time.Minute), true
		}
		return s.depart, true
	}
	return time.Time{}, false
}

// contradicts reports whether 511's reported point disagrees with 511's own
// stop updates at the moment of the fix: it lies on a segment before a stop
// the train had left by then, or on or past a stop it had not yet reached,
// and more than contradictRadiusM from that stop. Stop times count only past
// departedGrace either side of the fix, so a train leaving or reaching a
// station as it reports is never a contradiction. With no stop updates there
// is nothing to contradict, and stop updates that are stale themselves, or
// more than contradictMaxLag older than the fix, never overrule it (#155).
func (m *merger) contradicts(r *run) bool {
	if r.next < 0 || r.cancelled {
		return false
	}
	if t := m.in.Trips; t == nil || t.Stale(m.in.Now) || m.fixTime(r).Sub(t.AsOf) > contradictMaxLag {
		return false
	}
	p := r.vp.GetPosition()
	lat, lon := float64(p.GetLatitude()), float64(p.GetLongitude())
	seg, _ := m.nearestSegment(r, lat, lon)
	fix := m.fixTime(r)
	left, notYet := -1, -1
	for i := range r.stops {
		at, ok := r.stopTime(i)
		if !ok {
			continue
		}
		if at.Before(fix.Add(-departedGrace)) {
			left = i
		}
		if notYet < 0 && at.After(fix.Add(departedGrace)) {
			notYet = i
		}
	}
	far := func(i int) bool {
		slat, slon := m.coord(r, i)
		return distanceM(lat, lon, slat, slon) > contradictRadiusM
	}
	return (left >= 0 && seg < left && far(left)) || (notYet >= 0 && seg >= notYet && far(notYet))
}

// estimate places a train from 511's stop times, as of the trip-updates copy
// they came in (so it moves only when 511 reports again, like a fix): between
// the last stop it had reached and the next, by the share of the time between
// them gone. Before its first stop it is at that stop, and after its last at
// the terminus: Between names that station twice, fraction 0, which means
// "at" it (#156). Nil when 511's stop times can't place it.
func (m *merger) estimate(r *run) *VehiclePosition {
	if m.in.Trips == nil {
		return nil
	}
	at := m.in.Trips.AsOf
	var timed []int
	var times []time.Time
	for i := range r.stops {
		if t, ok := r.stopTime(i); ok {
			timed, times = append(timed, i), append(times, t)
		}
	}
	if len(timed) < 2 {
		return nil
	}
	k := -1 // the last timed stop reached by `at`
	for j, t := range times {
		if !t.After(at) {
			k = j
		}
	}
	var a, b int
	frac := 0.0
	switch {
	case k < 0:
		a, b = 0, 0
	case k == len(timed)-1:
		a, b = k, k
	default:
		a, b = k, k+1
		if span := times[b].Sub(times[a]); span > 0 {
			frac = math.Min(1, float64(at.Sub(times[a]))/float64(span))
		}
	}
	frac = math.Round(frac*1000) / 1000
	alat, alon := m.coord(r, timed[a])
	blat, blon := m.coord(r, timed[b])
	return &VehiclePosition{
		Train:      string(r.train.Number),
		Service:    r.train.Service,
		Direction:  r.train.Direction,
		Lat:        math.Round((alat+(blat-alat)*frac)*1e6) / 1e6,
		Lon:        math.Round((alon+(blon-alon)*frac)*1e6) / 1e6,
		Between:    [2]string{r.train.Stops[timed[a]].StationID, r.train.Stops[timed[b]].StationID},
		Fraction:   frac,
		AsOf:       at.UTC(),
		Provenance: m.live,
		Estimated:  EstimatedFromStopTimes,
	}
}

// project returns where (lat, lon) falls along a→b, clamped to [0, 1].
func project(lat, lon, alat, alon, blat, blon float64) float64 {
	k := math.Cos(alat * math.Pi / 180)
	ax, ay := alon*k, alat
	bx, by := blon*k, blat
	px, py := lon*k, lat
	dx, dy := bx-ax, by-ay
	l2 := dx*dx + dy*dy
	if l2 == 0 {
		return 0
	}
	t := ((px-ax)*dx + (py-ay)*dy) / l2
	return math.Max(0, math.Min(1, t))
}

func distanceM(lat1, lon1, lat2, lon2 float64) float64 {
	const r = 6371000
	p1, p2 := lat1*math.Pi/180, lat2*math.Pi/180
	dp, dl := p2-p1, (lon2-lon1)*math.Pi/180
	a := math.Sin(dp/2)*math.Sin(dp/2) + math.Cos(p1)*math.Cos(p2)*math.Sin(dl/2)*math.Sin(dl/2)
	return 2 * r * math.Asin(math.Sqrt(a))
}

func (m *merger) alerts() []Alert {
	out := []Alert{}
	if m.in.Alerts == nil {
		return out
	}
	for _, e := range m.in.Alerts.Msg.GetEntity() {
		a := e.GetAlert()
		if a == nil {
			continue
		}
		al := Alert{
			ID:         e.GetId(),
			Title:      translate(a.GetHeaderText()),
			Body:       translate(a.GetDescriptionText()),
			URL:        translate(a.GetUrl()),
			Provenance: m.live,
			Affects:    Affects{StationIDs: []string{}, TrainNumbers: []string{}, RouteIDs: []string{}},
		}
		if a.Effect != nil {
			al.Effect = strings.ReplaceAll(strings.ToLower(a.GetEffect().String()), "_", "-")
		}
		// Active periods: drop alerts that have ended; report the current or
		// next period.
		ended := len(a.GetActivePeriod()) > 0
		for _, p := range a.GetActivePeriod() {
			if p.GetEnd() != 0 && time.Unix(int64(p.GetEnd()), 0).Before(m.in.Now) {
				continue
			}
			ended = false
			start := time.Unix(int64(p.GetStart()), 0).UTC()
			if p.GetStart() == 0 {
				start = m.in.Alerts.AsOf.UTC()
			}
			if al.StartsAt.IsZero() || start.Before(al.StartsAt) {
				al.StartsAt = start
				al.EndsAt = nil
				if p.GetEnd() != 0 {
					end := time.Unix(int64(p.GetEnd()), 0).UTC()
					al.EndsAt = &end
				}
			}
		}
		if ended {
			continue
		}
		if al.StartsAt.IsZero() {
			al.StartsAt = m.in.Alerts.AsOf.UTC()
		}
		al.Severity = severity(a, al.StartsAt.After(m.in.Now))

		stations, trains, routes := map[string]bool{}, map[string]bool{}, map[string]bool{}
		for _, ie := range a.GetInformedEntity() {
			named := false
			if id, ok := m.s.StationForStop(ie.GetStopId()); ok {
				stations[id], named = true, true
				if e, ok := m.s.Elevator(ie.GetStopId()); ok && !hasElevator(al.Affects.Elevators, e.ID) {
					al.Affects.Elevators = append(al.Affects.Elevators, AffectedElevator{ID: e.ID, StationID: id, Name: e.Name})
				}
			}
			if tid := ie.GetTrip().GetTripId(); tid != "" {
				if t, ok := m.s.TrainByTrip(tid); ok {
					trains[string(t.Number)] = true
				} else {
					trains[tid] = true
				}
				named = true
			}
			if rid := ie.GetRouteId(); rid != "" {
				routes[rid], named = true, true
			} else if rid := ie.GetTrip().GetRouteId(); rid != "" {
				routes[rid], named = true, true
			}
			if !named && ie.GetAgencyId() != "" {
				al.Affects.AgencyWide = true
			}
		}
		if len(a.GetInformedEntity()) == 0 {
			al.Affects.AgencyWide = true
		}
		al.Affects.StationIDs = keys(stations)
		al.Affects.TrainNumbers = keys(trains)
		sort.Slice(al.Affects.TrainNumbers, func(i, j int) bool { return trainLess(al.Affects.TrainNumbers[i], al.Affects.TrainNumbers[j]) })
		al.Affects.RouteIDs = keys(routes)
		out = append(out, al)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// severity maps GTFS-RT severity (or, when 511 leaves it unset, effect) to
// the AlertCard vocabulary. Anything that has not started yet is planned.
func severity(a *gtfs.Alert, future bool) string {
	if future {
		return "planned"
	}
	switch a.GetSeverityLevel() {
	case gtfs.Alert_SEVERE:
		return "major"
	case gtfs.Alert_WARNING:
		return "minor"
	case gtfs.Alert_INFO:
		return "info"
	}
	switch a.GetEffect() {
	case gtfs.Alert_NO_SERVICE, gtfs.Alert_SIGNIFICANT_DELAYS, gtfs.Alert_REDUCED_SERVICE:
		return "major"
	case gtfs.Alert_DETOUR, gtfs.Alert_MODIFIED_SERVICE, gtfs.Alert_STOP_MOVED, gtfs.Alert_ADDITIONAL_SERVICE:
		return "minor"
	}
	return "info"
}

func translate(ts *gtfs.TranslatedString) string {
	if ts == nil || len(ts.GetTranslation()) == 0 {
		return ""
	}
	for _, t := range ts.GetTranslation() {
		if l := strings.ToLower(t.GetLanguage()); l == "en" || strings.HasPrefix(l, "en-") {
			return t.GetText()
		}
	}
	return ts.GetTranslation()[0].GetText()
}

func hasElevator(es []AffectedElevator, id string) bool {
	for _, e := range es {
		if e.ID == id {
			return true
		}
	}
	return false
}

func filterAlerts(all []Alert, keep func(Alert) bool) []Alert {
	out := []Alert{}
	for _, a := range all {
		if keep(a) {
			out = append(out, a)
		}
	}
	return out
}

func has(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}

func hasAny(xs []string, set map[string]bool) bool {
	for _, v := range xs {
		if set[v] {
			return true
		}
	}
	return false
}

func keys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// trainLess orders train numbers numerically ("99" before "101").
func trainLess(a, b string) bool {
	if len(a) != len(b) {
		return len(a) < len(b)
	}
	return a < b
}
