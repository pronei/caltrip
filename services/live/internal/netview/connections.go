package netview

import (
	"sort"
	"strings"
	"time"

	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/netdata"
)

// connectionRows is how many departures each system lists.
const connectionRows = 4

// ConnectionDeparture is one departure of a connecting system.
type ConnectionDeparture struct {
	Line        string           `json:"line"`
	LineName    string           `json:"lineName"`
	Color       string           `json:"color"`
	Destination string           `json:"destination,omitempty"`
	At          time.Time        `json:"at"`
	Source      string           `json:"source"`     // live (511's) | estimated (BART's own stop times) | timetable
	Provenance  merge.Provenance `json:"provenance"` // live | schedule | illustrative
}

// ConnectionSystem is one system a Caltrain station connects to.
type ConnectionSystem struct {
	System     string                `json:"system"`
	Station    string                `json:"station"` // that system's station here
	Name       string                `json:"name"`
	Feed       string                `json:"feed"` // "511" | "bart" | "replay"
	Stale      bool                  `json:"stale"`
	AsOf       *time.Time            `json:"asOf"`
	Departures []ConnectionDeparture `json:"departures"` // the next 4, soonest first
	Note       string                `json:"note,omitempty"`
}

// ConnectionsView is the payload of /now/connections/{station}.
type ConnectionsView struct {
	merge.Header
	Station string             `json:"station"`
	Systems []ConnectionSystem `json:"systems"` // one per connecting system, in the file's order; [] for none
}

// ConnectionsPatch replaces the systems whole.
type ConnectionsPatch struct {
	merge.Header
	Station string             `json:"station"`
	Systems []ConnectionSystem `json:"systems"`
}

// hasTimetable: only ferries and regional rail have one here.
func hasTimetable(system string) bool { return system == "ferry" || system == "rail" }

// Connections builds one view per Caltrain station in the network.
func (b *Builder) Connections(in Input) map[string]*ConnectionsView {
	b.trim(in)
	out := map[string]*ConnectionsView{}
	for _, ct := range b.n.Stations("caltrain") {
		v := &ConnectionsView{Header: header(in.RegionalTrips, in), Station: ct.ID, Systems: []ConnectionSystem{}}
		first := true
		for _, sys := range b.n.Interchanges(ct.ID) {
			st, ok := b.n.Near(ct.ID, sys)
			if !ok {
				continue
			}
			cs := b.connection(sys, st, in)
			// The view is as fresh as its stalest system.
			h := header(b.feedOf(sys, in), in)
			if first || h.Stale || (h.AsOf != nil && v.AsOf != nil && h.AsOf.Before(*v.AsOf)) {
				v.Header = h
			}
			first = false
			v.Systems = append(v.Systems, cs)
		}
		out[ct.ID] = v
	}
	return out
}

func (b *Builder) feedOf(sys string, in Input) *merge.Feed {
	if sys == "bart" {
		return in.BARTTrips
	}
	return in.RegionalTrips
}

func (b *Builder) connection(sys string, st *netdata.Station, in Input) ConnectionSystem {
	cs := ConnectionSystem{System: sys, Station: st.ID, Name: st.Name, Feed: "511", Departures: []ConnectionDeparture{}, Note: in.Notes[sys]}
	source := "live"
	if sys == "bart" {
		cs.Feed, source = "bart", "estimated"
	}
	if in.Replay {
		cs.Feed = "replay"
	}
	if sys == "bart" && in.Positions["bart"] == PositionsNone && cs.Note != "" {
		return cs // BART switched off, with the reason on its row
	}
	f := b.feedOf(sys, in)
	if f != nil {
		at := f.AsOf.UTC()
		cs.AsOf = &at
	}
	cs.Stale = f.Stale(in.Now)
	prov := provenance(in)
	live := map[string]bool{} // trips the feed mentions, without operator prefix
	if !cs.Stale {
		for _, e := range f.Msg.GetEntity() {
			tu := e.GetTripUpdate()
			if tu == nil {
				continue
			}
			trip := tu.GetTrip().GetTripId()
			live[bare(trip)] = true
			all := known(b.stopTimes(sys, tu))
			if len(all) == 0 {
				continue
			}
			last := all[len(all)-1]
			for _, s := range all[:len(all)-1] { // a train ending here is no departure
				if s.station != st.ID || !s.dep.After(in.Now) {
					continue
				}
				l := b.lineFor(sys, trip, tu.GetTrip().GetRouteId(), all, all)
				d := ConnectionDeparture{At: s.dep.UTC(), Source: source, Provenance: prov, Destination: b.stationName(last.station)}
				if l != nil {
					d.Line, d.LineName, d.Color = l.ID, l.Name, l.Color
				}
				cs.Departures = append(cs.Departures, d)
				break
			}
		}
	}
	if hasTimetable(sys) {
		ttProv := merge.FromSchedule
		if in.Replay {
			ttProv = merge.FromIllustrative
		}
		for _, d := range b.tt.Next(sys, st.ID, in.Now, connectionRows+len(live)) {
			if live[bare(d.Trip)] {
				continue
			}
			c := ConnectionDeparture{At: d.At.UTC(), Source: "timetable", Provenance: ttProv, Destination: b.stationName(d.Destination)}
			if l, ok := b.n.Line(d.Line); ok {
				c.Line, c.LineName, c.Color = l.ID, l.Name, l.Color
			}
			cs.Departures = append(cs.Departures, c)
		}
	}
	// A silent feed of a system with no timetable here (BART, VTA, Muni) has no
	// departures and stale: true; nothing is guessed in their place. Its words
	// are the page's (ConnectionsLive.tsx › NO_LIVE_TIMES): Note carries only a
	// reason of the service's own, such as the budget switching a feed off.
	sort.SliceStable(cs.Departures, func(i, j int) bool { return cs.Departures[i].At.Before(cs.Departures[j].At) })
	if len(cs.Departures) > connectionRows {
		cs.Departures = cs.Departures[:connectionRows]
	}
	return cs
}

// bare is a trip id without its operator prefix: the regional feed and the
// timetables file may write the same trip either way.
func bare(trip string) string {
	if _, rest, ok := strings.Cut(trip, ":"); ok {
		return rest
	}
	return trip
}

// DiffConnections: a snapshot first, then the systems whole when they change.
func DiffConnections(old, new *ConnectionsView) (merge.Event, bool) {
	if old == nil {
		return merge.Event{Type: merge.EventSnapshot, Data: new}, true
	}
	same := sameJSON(old.Systems, new.Systems)
	return merge.Finish(old.Header, new.Header, ConnectionsPatch{Header: new.Header, Station: new.Station, Systems: new.Systems}, same)
}
