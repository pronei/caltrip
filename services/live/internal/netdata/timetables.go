package netdata

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Timetables are the ferry and regional-rail trips of
// packages/data/generated/network-timetables.json: BART, VTA and Muni have
// none, and nothing is guessed for them.
type Timetables struct {
	loc *time.Location
	// system → station → departures from it on each day type
	at map[string]map[string][]ttDeparture
}

type ttDeparture struct {
	trip, line, destination string
	days                    []string // weekday | saturday | sunday
	secs                    int      // seconds after the service day's noon minus 12 h; may pass 24:00
}

// Departure is one timetabled departure. Destination is the trip's last
// station (a network station id); Trip is the GTFS trip id as the file writes
// it ("SB:…"), so a live update of the same trip can replace it.
type Departure struct {
	Trip, Line, Destination string
	At                      time.Time
}

// LoadTimetables reads the timetables. A missing file is not an error: an
// empty set.
func LoadTimetables(path string) (*Timetables, error) {
	loc, err := time.LoadLocation("America/Los_Angeles")
	if err != nil {
		return nil, err
	}
	t := &Timetables{loc: loc, at: map[string]map[string][]ttDeparture{}}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return t, nil
	}
	if err != nil {
		return nil, err
	}
	var f struct {
		Trips []struct {
			ID     string      `json:"id"`
			System string      `json:"system"`
			Line   string      `json:"line"`
			Days   []string    `json:"days"`
			Stops  [][2]string `json:"stops"`
		} `json:"trips"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	for _, tr := range f.Trips {
		if len(tr.Stops) < 2 {
			continue
		}
		dest := tr.Stops[len(tr.Stops)-1][0]
		for _, s := range tr.Stops[:len(tr.Stops)-1] { // the last stop is no departure
			secs, err := clock(s[1])
			if err != nil {
				return nil, fmt.Errorf("%s: %w", path, err)
			}
			if t.at[tr.System] == nil {
				t.at[tr.System] = map[string][]ttDeparture{}
			}
			t.at[tr.System][s[0]] = append(t.at[tr.System][s[0]], ttDeparture{trip: tr.ID, line: tr.Line, destination: dest, days: tr.Days, secs: secs})
		}
	}
	return t, nil
}

func clock(s string) (int, error) {
	h, m, ok := strings.Cut(s, ":")
	hh, err1 := strconv.Atoi(h)
	mm, err2 := strconv.Atoi(m)
	if !ok || err1 != nil || err2 != nil {
		return 0, fmt.Errorf("bad time %q", s)
	}
	return hh*3600 + mm*60, nil
}

func dayType(d time.Weekday) string {
	switch d {
	case time.Saturday:
		return "saturday"
	case time.Sunday:
		return "sunday"
	}
	return "weekday"
}

// Next is up to n departures from station after the given time, soonest
// first. Yesterday's service day is read too, for trips past 24:00, and tomorrow's. Holidays
// are not known: a holiday reads as its weekday.
func (t *Timetables) Next(system, station string, after time.Time, n int) []Departure {
	deps := t.at[system][station]
	if len(deps) == 0 || n <= 0 {
		return nil
	}
	local := after.In(t.loc)
	var out []Departure
	for back := 1; back >= -1; back-- {
		y, m, d := local.Date()
		// GTFS times count from noon minus 12 h, which is midnight except on the two days the clocks change.
		day := time.Date(y, m, d-back, 12, 0, 0, 0, t.loc).Add(-12 * time.Hour)
		dt := dayType(time.Date(y, m, d-back, 12, 0, 0, 0, t.loc).Weekday())
		for _, dep := range deps {
			if !has(dep.days, dt) {
				continue
			}
			at := day.Add(time.Duration(dep.secs) * time.Second)
			if at.After(after) {
				out = append(out, Departure{Trip: dep.trip, Line: dep.line, Destination: dep.destination, At: at})
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].At.Before(out[j].At) })
	if len(out) > n {
		out = out[:n]
	}
	return out
}

// First is the system's earliest departure after the given time, from any of
// its stations, as Next reads each station's.
func (t *Timetables) First(system string, after time.Time) (Departure, bool) {
	var first Departure
	ok := false
	for station := range t.at[system] {
		for _, d := range t.Next(system, station, after, 1) {
			if !ok || d.At.Before(first.At) {
				first, ok = d, true
			}
		}
	}
	return first, ok
}

func has(days []string, d string) bool {
	for _, x := range days {
		if x == d {
			return true
		}
	}
	return false
}
