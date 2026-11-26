// Package netdata reads the network file packages/data generates from 511's
// regional GTFS (packages/data/generated/network.json): the systems the map
// draws, their lines with each stop's distance along the line, their stations
// and which Caltrain stations connect to which systems. The live service uses
// it to place every system's trains and to list connections. It also reads the
// small ferry and regional-rail timetables beside it.
package netdata

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"strings"
)

// Stop is a station on a line, metres from the line's start.
type Stop struct {
	Station string  `json:"station"`
	AlongM  float64 `json:"alongM"`
}

type Line struct {
	ID       string       `json:"id"`
	System   string       `json:"-"`
	Name     string       `json:"name"`
	Color    string       `json:"color"`
	RouteIDs []string     `json:"routeIds"`
	Shape    [][2]float64 `json:"shape"` // lon, lat
	LengthM  float64      `json:"lengthM"`
	Stops    []Stop       `json:"stops"` // in travel order of the line's direction 0; AlongM never decreases

	cum []float64 // metres from the start to each shape point
}

type Station struct {
	ID      string   `json:"id"`
	System  string   `json:"-"`
	Name    string   `json:"name"`
	Lon     float64  `json:"lon"`
	Lat     float64  `json:"lat"`
	StopIDs []string `json:"stopIds"`
}

type file struct {
	Systems []struct {
		ID        string     `json:"id"`
		Operators []string   `json:"operators"`
		Lines     []*Line    `json:"lines"`
		Stations  []*Station `json:"stations"`
	} `json:"systems"`
	Interchanges map[string][]string `json:"interchanges"`
}

// Network answers lookups by the ids 511's and BART's feeds use.
type Network struct {
	systems      []string
	operators    map[string][]string // system → operators ("SB", "GF")
	lines        map[string][]*Line  // system → lines, in file order
	byRoute      map[string]*Line
	byStation    map[string]*Station
	stations     map[string][]*Station          // system → stations, in file order
	byStop       map[string]*Station            // first in file order
	bySystemStop map[string]map[string]*Station // system → stop id → station
	interchanges map[string][]string
}

// bartStops is BART's platform stop_id → stop_code from BART's own GTFS: the
// code is the id 511's regional feed (and so the network file) uses for the
// same platform. BART's own GTFS-RT feed names platforms by stop_id ("W40-3").
// #189 moves these into network.json's stopIds; then this table goes.
//
//go:embed bart-stops.csv
var bartStops string

var bartCode = func() map[string]string {
	out := map[string]string{}
	for _, line := range strings.Split(bartStops, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || line == "stop_id,stop_code" {
			continue
		}
		if id, code, ok := strings.Cut(line, ","); ok {
			out[id] = code
		}
	}
	return out
}()

// Load reads the network file. A missing file is an error: the caller runs
// without the views that need it.
func Load(path string) (*Network, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var f file
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	n := &Network{
		operators: map[string][]string{}, lines: map[string][]*Line{}, byRoute: map[string]*Line{},
		byStation: map[string]*Station{}, stations: map[string][]*Station{}, byStop: map[string]*Station{}, bySystemStop: map[string]map[string]*Station{},
		interchanges: f.Interchanges,
	}
	for _, s := range f.Systems {
		n.systems = append(n.systems, s.ID)
		n.operators[s.ID] = s.Operators
		n.bySystemStop[s.ID] = map[string]*Station{}
		for _, st := range s.Stations {
			st.System = s.ID
			n.byStation[st.ID] = st
			n.stations[s.ID] = append(n.stations[s.ID], st)
			for _, id := range st.StopIDs {
				n.bySystemStop[s.ID][id] = st
				if _, ok := n.byStop[id]; !ok {
					n.byStop[id] = st
				}
			}
		}
		for _, l := range s.Lines {
			l.System = s.ID
			Measured(l)
			n.lines[s.ID] = append(n.lines[s.ID], l)
			for _, r := range l.RouteIDs {
				n.byRoute[r] = l
			}
		}
	}
	return n, nil
}

// Systems are the systems in the file's order.
func (n *Network) Systems() []string { return n.systems }

// Operators are a system's 511 operator ids ("BA"; "SB", "GF").
func (n *Network) Operators(system string) []string { return n.operators[system] }

// Lines are a system's lines in the file's order.
func (n *Network) Lines(system string) []*Line { return n.lines[system] }

// Line is the line with this network id ("bart:red").
func (n *Network) Line(id string) (*Line, bool) {
	for _, s := range n.systems {
		for _, l := range n.lines[s] {
			if l.ID == id {
				return l, true
			}
		}
	}
	return nil, false
}

// LineByRoute finds the line a 511 route id ("BA:Red-S") runs on.
func (n *Network) LineByRoute(routeID string) (*Line, bool) {
	l, ok := n.byRoute[routeID]
	return l, ok
}

// Stations are a system's stations in the file's order.
func (n *Network) Stations(system string) []*Station { return n.stations[system] }

// Station is the station with this network id.
func (n *Network) Station(id string) (*Station, bool) {
	s, ok := n.byStation[id]
	return s, ok
}

// StationByStop finds the station a feed's stop id belongs to: the id as
// written (the first system in the file's order that has it), then BART's own
// platform id through BART's stop codes.
func (n *Network) StationByStop(stopID string) (*Station, bool) {
	if s, ok := n.byStop[stopID]; ok {
		return s, true
	}
	if code, ok := bartCode[stopID]; ok {
		return n.StationIn("bart", code)
	}
	return nil, false
}

// StationIn is StationByStop inside one system. Parents shared between
// systems ("mtc:millbrae-bart") find that system's own station.
func (n *Network) StationIn(system, stopID string) (*Station, bool) {
	m := n.bySystemStop[system]
	if s, ok := m[stopID]; ok {
		return s, true
	}
	if system == "bart" {
		if code, ok := bartCode[stopID]; ok {
			s, ok := m[code]
			return s, ok
		}
	}
	return nil, false
}

// StopOn is the station's stop on l and its index in l.Stops.
func (n *Network) StopOn(l *Line, station string) (Stop, int, bool) {
	for i, s := range l.Stops {
		if s.Station == station {
			return s, i, true
		}
	}
	return Stop{}, -1, false
}

// LineFor is the first line of system (in the file's order) whose stops hold
// every station in stations, in order or in reverse: for a feed that names no
// route (BART's own).
func (n *Network) LineFor(system string, stations []string) (*Line, bool) {
	if len(stations) == 0 {
		return nil, false
	}
	for _, l := range n.lines[system] {
		idx := make([]int, len(stations))
		ok := true
		for i, st := range stations {
			if _, j, found := n.StopOn(l, st); found {
				idx[i] = j
			} else {
				ok = false
				break
			}
		}
		if !ok {
			continue
		}
		up, down := true, true
		for i := 1; i < len(idx); i++ {
			up = up && idx[i] > idx[i-1]
			down = down && idx[i] < idx[i-1]
		}
		if up || down {
			return l, true
		}
	}
	return nil, false
}

// Interchanges are the systems a Caltrain station connects to, in the file's
// order; empty, never nil, for a station with none.
func (n *Network) Interchanges(caltrainStation string) []string {
	out := []string{}
	ic := n.interchanges[caltrainStation]
	for _, s := range n.systems {
		for _, x := range ic {
			if x == s {
				out = append(out, s)
			}
		}
	}
	return out
}

// Near is system's station nearest the Caltrain station.
func (n *Network) Near(caltrainStation, system string) (*Station, bool) {
	c, ok := n.byStation[caltrainStation]
	if !ok {
		return nil, false
	}
	var best *Station
	bestD := math.Inf(1)
	for _, st := range n.byStation {
		if st.System != system {
			continue
		}
		if d := Distance([2]float64{c.Lon, c.Lat}, [2]float64{st.Lon, st.Lat}); d < bestD || (d == bestD && best != nil && st.ID < best.ID) {
			best, bestD = st, d
		}
	}
	return best, best != nil
}

// At is the point alongM metres along the line, clamped to its ends.
func (l *Line) At(alongM float64) (lon, lat float64) {
	if len(l.Shape) == 0 {
		return 0, 0
	}
	if alongM <= 0 || len(l.Shape) == 1 {
		return l.Shape[0][0], l.Shape[0][1]
	}
	for i := 1; i < len(l.Shape); i++ {
		if alongM <= l.cum[i] {
			seg := l.cum[i] - l.cum[i-1]
			t := 0.0
			if seg > 0 {
				t = (alongM - l.cum[i-1]) / seg
			}
			a, b := l.Shape[i-1], l.Shape[i]
			return a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])
		}
	}
	end := l.Shape[len(l.Shape)-1]
	return end[0], end[1]
}

// Measured works out the distance along l's shape to each of its points, for
// At and Cum, and returns l. Load does this; a line built by hand needs it.
func Measured(l *Line) *Line {
	l.cum = make([]float64, len(l.Shape))
	for i := 1; i < len(l.Shape); i++ {
		l.cum[i] = l.cum[i-1] + Distance(l.Shape[i-1], l.Shape[i])
	}
	return l
}

// Cum is the distance from the line's start to each shape point.
func (l *Line) Cum() []float64 { return l.cum }

func (l *Line) measured() float64 {
	if len(l.cum) == 0 {
		return 0
	}
	return l.cum[len(l.cum)-1]
}

const earthR = 6371008.8

// Distance in metres between two lon/lat points on a local equirectangular
// projection: the same arithmetic tools/map measured the lines with.
func Distance(a, b [2]float64) float64 {
	rad := math.Pi / 180
	x := (b[0] - a[0]) * rad * math.Cos((a[1]+b[1])/2*rad)
	y := (b[1] - a[1]) * rad
	return math.Hypot(x, y) * earthR
}
